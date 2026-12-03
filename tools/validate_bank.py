#!/usr/bin/env python3
"""Validate JLPT grammar sprint manifest (data/levels.json) and level bank files."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

VALID_STATUSES = {"ready", "coming_soon"}
VALID_QUESTION_TYPES = {"single_choice", "star_order", "cloze"}
DEPRECATED_QUESTION_FIELDS = {"is_star", "passage", "passage_title", "full_translation"}
DEPRECATED_GRAMMAR_FIELDS = {"meaning_zh"}


def check_ruby_syntax(text: str, field_path: str, errors: list[str]) -> None:
    """Ensure all {kanji|kana} ruby annotations are properly balanced and non-empty."""
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == "}":
            errors.append(f"{field_path}: stray closing '}}' at index {i}")
            i += 1
            continue
        if ch == "{":
            end = text.find("}", i + 1)
            if end == -1:
                errors.append(f"{field_path}: unclosed '{{' at index {i}")
                return
            inner = text[i + 1 : end]
            if "{" in inner:
                errors.append(f"{field_path}: nested '{{' inside ruby tag '{{{inner}}}'")
            elif inner.count("|") != 1:
                errors.append(f"{field_path}: ruby tag '{{{inner}}}' must contain exactly one '|'")
            else:
                base, reading = inner.split("|", 1)
                if not base.strip() or not reading.strip():
                    errors.append(f"{field_path}: empty kanji or reading in '{{{inner}}}'")
            i = end + 1
            continue
        i += 1


def is_non_empty_str(val: Any) -> bool:
    return isinstance(val, str) and len(val.strip()) > 0


def is_pos_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool) and val > 0


def validate_bank_file(bank_path: Path, expected_level: str | None = None) -> tuple[list[str], dict[str, int]]:
    errors: list[str] = []
    stats = {"questionCount": 0, "grammarCount": 0, "setCount": 0, "passageCount": 0}

    if not bank_path.is_file():
        return [f"{bank_path}: file not found"], stats

    try:
        data = json.loads(bank_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"{bank_path}: invalid JSON ({exc})"], stats

    if not isinstance(data, dict):
        return [f"{bank_path}: root must be a JSON object"], stats

    prefix = str(bank_path)

    if data.get("schemaVersion") != 1:
        errors.append(f"{prefix}: schemaVersion must be 1")
    level = data.get("level")
    if not is_non_empty_str(level):
        errors.append(f"{prefix}: level must be a non-empty string")
    elif expected_level and level != expected_level:
        errors.append(f"{prefix}: level '{level}' does not match expected '{expected_level}'")

    # meta
    meta = data.get("meta")
    if not isinstance(meta, dict):
        errors.append(f"{prefix}: meta must be an object")
    else:
        for key in ("title", "subtitle", "badge", "cheatsheetTitle"):
            if not is_non_empty_str(meta.get(key)):
                errors.append(f"{prefix}.meta.{key}: must be a non-empty string")
        if not is_pos_int(meta.get("defaultExamMinutes")):
            errors.append(f"{prefix}.meta.defaultExamMinutes: must be a positive integer")
        notices = meta.get("notices")
        if not isinstance(notices, list):
            errors.append(f"{prefix}.meta.notices: must be a list")
        else:
            for idx, notice in enumerate(notices):
                npath = f"{prefix}.meta.notices[{idx}]"
                if not isinstance(notice, dict):
                    errors.append(f"{npath}: must be an object")
                    continue
                for nkey in ("type", "title", "body"):
                    if not is_non_empty_str(notice.get(nkey)):
                        errors.append(f"{npath}.{nkey}: must be a non-empty string")
                    else:
                        check_ruby_syntax(notice[nkey], f"{npath}.{nkey}", errors)

    # lessons
    lessons = data.get("lessons")
    lesson_ids: set[Any] = set()
    if not isinstance(lessons, list):
        errors.append(f"{prefix}.lessons: must be a list")
    else:
        for idx, item in enumerate(lessons):
            lpath = f"{prefix}.lessons[{idx}]"
            if not isinstance(item, dict):
                errors.append(f"{lpath}: must be an object")
                continue
            lid = item.get("id")
            if lid is None or isinstance(lid, bool) or not isinstance(lid, (int, str)):
                errors.append(f"{lpath}.id: must be an int or string")
            elif lid in lesson_ids:
                errors.append(f"{lpath}.id: duplicate lesson id {lid!r}")
            else:
                lesson_ids.add(lid)
            if not is_non_empty_str(item.get("label")):
                errors.append(f"{lpath}.label: must be a non-empty string")

    # sections
    sections = data.get("sections")
    section_types: dict[str, str] = {}
    if not isinstance(sections, list) or not sections:
        errors.append(f"{prefix}.sections: must be a non-empty list")
    else:
        for idx, item in enumerate(sections):
            spath = f"{prefix}.sections[{idx}]"
            if not isinstance(item, dict):
                errors.append(f"{spath}: must be an object")
                continue
            sid = item.get("id")
            stype = item.get("type")
            if not is_non_empty_str(sid):
                errors.append(f"{spath}.id: must be a non-empty string")
            elif sid in section_types:
                errors.append(f"{spath}.id: duplicate section id {sid!r}")
            if not is_non_empty_str(item.get("label")):
                errors.append(f"{spath}.label: must be a non-empty string")
            if stype not in VALID_QUESTION_TYPES:
                errors.append(f"{spath}.type: must be one of {sorted(VALID_QUESTION_TYPES)}")
            if is_non_empty_str(sid) and stype in VALID_QUESTION_TYPES:
                section_types[sid] = stype

    # sets
    sets = data.get("sets")
    set_ids: set[Any] = set()
    if not isinstance(sets, list) or not sets:
        errors.append(f"{prefix}.sets: must be a non-empty list")
    else:
        stats["setCount"] = len(sets)
        for idx, item in enumerate(sets):
            stpath = f"{prefix}.sets[{idx}]"
            if not isinstance(item, dict):
                errors.append(f"{stpath}: must be an object")
                continue
            sid = item.get("set_id")
            if sid is None or isinstance(sid, bool) or not isinstance(sid, (int, str)):
                errors.append(f"{stpath}.set_id: must be an int or string")
            elif sid in set_ids:
                errors.append(f"{stpath}.set_id: duplicate set_id {sid!r}")
            else:
                set_ids.add(sid)
            if not is_non_empty_str(item.get("title")):
                errors.append(f"{stpath}.title: must be a non-empty string")
            if not isinstance(item.get("subtitle"), str):
                errors.append(f"{stpath}.subtitle: must be a string")
            if not is_pos_int(item.get("recommended_time_min")):
                errors.append(f"{stpath}.recommended_time_min: must be a positive integer")

    # passages
    passages = data.get("passages")
    passage_map: dict[str, dict[str, Any]] = {}
    if not isinstance(passages, dict):
        errors.append(f"{prefix}.passages: must be an object")
    else:
        stats["passageCount"] = len(passages)
        for pid, pval in passages.items():
            ppath = f"{prefix}.passages[{pid!r}]"
            if not is_non_empty_str(pid):
                errors.append(f"{ppath}: passage key must be a non-empty string")
                continue
            if not isinstance(pval, dict):
                errors.append(f"{ppath}: must be an object")
                continue
            passage_map[pid] = pval
            for pkey in ("title", "body", "full_translation"):
                if not is_non_empty_str(pval.get(pkey)):
                    errors.append(f"{ppath}.{pkey}: must be a non-empty string")
                else:
                    check_ruby_syntax(pval[pkey], f"{ppath}.{pkey}", errors)

    # grammar
    grammar = data.get("grammar")
    grammar_ids: set[str] = set()
    if not isinstance(grammar, list):
        errors.append(f"{prefix}.grammar: must be a list")
    else:
        stats["grammarCount"] = len(grammar)
        for idx, g in enumerate(grammar):
            gpath = f"{prefix}.grammar[{idx}]"
            if not isinstance(g, dict):
                errors.append(f"{gpath}: must be an object")
                continue
            for dep in DEPRECATED_GRAMMAR_FIELDS:
                if dep in g:
                    errors.append(f"{gpath}: deprecated field '{dep}' should be removed")
            gid = g.get("id")
            if not is_non_empty_str(gid):
                errors.append(f"{gpath}.id: must be a non-empty string")
            elif gid in grammar_ids:
                errors.append(f"{gpath}.id: duplicate grammar id {gid!r}")
            else:
                grammar_ids.add(gid)
            if lesson_ids and g.get("lesson") not in lesson_ids:
                errors.append(f"{gpath}.lesson: {g.get('lesson')!r} not in lessons")
            for gkey in ("pattern", "pattern_ruby", "connection", "meaning", "note"):
                if not isinstance(g.get(gkey), str):
                    errors.append(f"{gpath}.{gkey}: must be a string")
                else:
                    if gkey in ("pattern", "pattern_ruby", "meaning") and not g[gkey].strip():
                        errors.append(f"{gpath}.{gkey}: must be a non-empty string")
                    check_ruby_syntax(g[gkey], f"{gpath}.{gkey}", errors)

    # questions
    questions = data.get("questions")
    question_ids: set[str] = set()
    if not isinstance(questions, list) or not questions:
        errors.append(f"{prefix}.questions: must be a non-empty list")
    else:
        stats["questionCount"] = len(questions)
        for idx, q in enumerate(questions):
            qpath = f"{prefix}.questions[{idx}]"
            if not isinstance(q, dict):
                errors.append(f"{qpath}: must be an object")
                continue
            qid = q.get("id")
            if is_non_empty_str(qid):
                qpath = f"{prefix}.questions[{qid}]"
                if qid in question_ids:
                    errors.append(f"{qpath}: duplicate question id")
                else:
                    question_ids.add(qid)
            else:
                errors.append(f"{qpath}.id: must be a non-empty string")

            for dep in DEPRECATED_QUESTION_FIELDS:
                if dep in q:
                    errors.append(f"{qpath}: deprecated field '{dep}' should not be present")

            if q.get("set") not in set_ids:
                errors.append(f"{qpath}.set: {q.get('set')!r} not found in sets")

            sec = q.get("section")
            qtype = q.get("type")
            if sec not in section_types:
                errors.append(f"{qpath}.section: {sec!r} not found in sections")
            if qtype not in VALID_QUESTION_TYPES:
                errors.append(f"{qpath}.type: must be one of {sorted(VALID_QUESTION_TYPES)}")
            elif sec in section_types and section_types[sec] != qtype:
                errors.append(
                    f"{qpath}.type: '{qtype}' does not match section '{sec}' type '{section_types[sec]}'"
                )

            if not is_pos_int(q.get("num")):
                errors.append(f"{qpath}.num: must be a positive integer")

            if lesson_ids and q.get("lesson") not in lesson_ids:
                errors.append(f"{qpath}.lesson: {q.get('lesson')!r} not in lessons")

            if grammar_ids:
                gid = q.get("grammar_id")
                if gid is not None and gid not in grammar_ids:
                    errors.append(f"{qpath}.grammar_id: {gid!r} not found in grammar")

            for text_key in (
                "grammar_pattern",
                "grammar_pattern_ruby",
                "prompt",
                "translation",
                "explanation",
            ):
                val = q.get(text_key)
                if not is_non_empty_str(val):
                    errors.append(f"{qpath}.{text_key}: must be a non-empty string")
                else:
                    check_ruby_syntax(val, f"{qpath}.{text_key}", errors)

            options = q.get("options")
            if not isinstance(options, list) or len(options) < 2:
                errors.append(f"{qpath}.options: must be a list of at least 2 options")
            else:
                for oi, opt in enumerate(options):
                    if not is_non_empty_str(opt):
                        errors.append(f"{qpath}.options[{oi}]: must be a non-empty string")
                    else:
                        check_ruby_syntax(opt, f"{qpath}.options[{oi}]", errors)

                ans = q.get("answer")
                if isinstance(ans, bool) or not isinstance(ans, int) or not (0 <= ans < len(options)):
                    errors.append(
                        f"{qpath}.answer: {ans!r} out of valid range 0..{len(options) - 1}"
                    )

                if qtype == "star_order":
                    full_order = q.get("full_order")
                    expected_perm = list(range(len(options)))
                    if (
                        not isinstance(full_order, list)
                        or any(isinstance(x, bool) or not isinstance(x, int) for x in full_order)
                        or sorted(full_order) != expected_perm
                    ):
                        errors.append(
                            f"{qpath}.full_order: must be a permutation of {expected_perm}, got {full_order!r}"
                        )
                    assembled = q.get("assembled_ruby")
                    if not is_non_empty_str(assembled):
                        errors.append(f"{qpath}.assembled_ruby: must be a non-empty string")
                    else:
                        check_ruby_syntax(assembled, f"{qpath}.assembled_ruby", errors)

            if qtype == "cloze":
                pid = q.get("passage_id")
                marker = q.get("blank_marker")
                if not is_non_empty_str(pid) or pid not in passage_map:
                    errors.append(f"{qpath}.passage_id: {pid!r} not found in passages")
                if not is_non_empty_str(marker):
                    errors.append(f"{qpath}.blank_marker: must be a non-empty string")
                elif pid in passage_map and isinstance(passage_map[pid].get("body"), str):
                    if marker not in passage_map[pid]["body"]:
                        errors.append(
                            f"{qpath}.blank_marker: {marker!r} not found in passages[{pid!r}].body"
                        )

    return errors, stats


def validate_manifest(manifest_path: Path, repo_root: Path) -> tuple[list[str], list[tuple[str, Path, dict[str, Any]]]]:
    errors: list[str] = []
    ready_entries: list[tuple[str, Path, dict[str, Any]]] = []

    if not manifest_path.is_file():
        return [f"{manifest_path}: file not found"], ready_entries

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"{manifest_path}: invalid JSON ({exc})"], ready_entries

    if not isinstance(manifest, dict):
        return [f"{manifest_path}: root must be a JSON object"], ready_entries

    prefix = str(manifest_path)
    if manifest.get("schemaVersion") != 1:
        errors.append(f"{prefix}: schemaVersion must be 1")

    levels = manifest.get("levels")
    if not isinstance(levels, list) or not levels:
        errors.append(f"{prefix}.levels: must be a non-empty list")
        return errors, ready_entries

    seen_ids: set[str] = set()
    ready_ids: set[str] = set()

    for idx, lv in enumerate(levels):
        lpath = f"{prefix}.levels[{idx}]"
        if not isinstance(lv, dict):
            errors.append(f"{lpath}: must be an object")
            continue
        lid = lv.get("id")
        if not is_non_empty_str(lid):
            errors.append(f"{lpath}.id: must be a non-empty string")
            continue
        if lid in seen_ids:
            errors.append(f"{lpath}.id: duplicate level id {lid!r}")
        seen_ids.add(lid)

        for key in ("label", "title", "tagline"):
            if not is_non_empty_str(lv.get(key)):
                errors.append(f"{lpath}.{key}: must be a non-empty string")

        status = lv.get("status")
        if status not in VALID_STATUSES:
            errors.append(f"{lpath}.status: must be one of {sorted(VALID_STATUSES)}")
            continue

        data_url = lv.get("dataUrl")
        course_url = lv.get("courseUrl")
        lv_stats = lv.get("stats")

        if status == "ready":
            ready_ids.add(lid)
            if not is_non_empty_str(data_url):
                errors.append(f"{lpath}.dataUrl: required for ready level")
            else:
                rel = data_url[2:] if data_url.startswith("./") else data_url
                bank_path = (repo_root / rel).resolve()
                ready_entries.append((lid, bank_path, lv_stats if isinstance(lv_stats, dict) else {}))
            if course_url is not None:
                if not is_non_empty_str(course_url):
                    errors.append(f"{lpath}.courseUrl: must be a non-empty string or null")
                else:
                    crel = course_url[2:] if course_url.startswith("./") else course_url
                    course_path = (repo_root / crel).resolve()
                    if not course_path.is_file():
                        errors.append(f"{lpath}.courseUrl: file not found ({course_url})")
                    else:
                        try:
                            cdata = json.loads(course_path.read_text(encoding="utf-8"))
                            if not isinstance(cdata, dict) or cdata.get("schemaVersion") != 1:
                                errors.append(f"{lpath}.courseUrl: invalid course.json schemaVersion")
                            elif cdata.get("level") != lid:
                                errors.append(
                                    f"{lpath}.courseUrl: course level {cdata.get('level')!r} != {lid!r}"
                                )
                            elif isinstance(lv_stats, dict):
                                for cskey in ("vocabCount", "lessonCount"):
                                    if cskey in lv_stats and lv_stats[cskey] != cdata.get(cskey):
                                        errors.append(
                                            f"{lpath}.stats.{cskey}={lv_stats[cskey]} "
                                            f"does not match course.json {cdata.get(cskey)}"
                                        )
                        except Exception as exc:
                            errors.append(f"{lpath}.courseUrl: invalid JSON ({exc})")
            if not isinstance(lv_stats, dict):
                errors.append(f"{lpath}.stats: required object for ready level")
            else:
                for skey in ("questionCount", "grammarCount", "setCount"):
                    if not isinstance(lv_stats.get(skey), int) or isinstance(lv_stats.get(skey), bool) or lv_stats[skey] < 0:
                        errors.append(f"{lpath}.stats.{skey}: must be a non-negative integer")
                for opt_key in ("vocabCount", "lessonCount"):
                    if opt_key in lv_stats:
                        val = lv_stats[opt_key]
                        if not isinstance(val, int) or isinstance(val, bool) or val < 0:
                            errors.append(f"{lpath}.stats.{opt_key}: must be a non-negative integer")
        else:
            if data_url is not None:
                errors.append(f"{lpath}.dataUrl: must be null when status is 'coming_soon'")
            if course_url is not None:
                errors.append(f"{lpath}.courseUrl: must be null when status is 'coming_soon'")
            if lv_stats is not None:
                errors.append(f"{lpath}.stats: must be null when status is 'coming_soon'")

    default_level = manifest.get("defaultLevel")
    if default_level not in seen_ids:
        errors.append(f"{prefix}.defaultLevel: {default_level!r} not found in levels")
    elif default_level not in ready_ids:
        errors.append(f"{prefix}.defaultLevel: {default_level!r} must have status 'ready'")

    return errors, ready_entries


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate JLPT grammar sprint manifest and bank JSON files."
    )
    parser.add_argument(
        "banks",
        nargs="*",
        help="Optional specific bank.json paths to validate. Defaults to all ready levels in data/levels.json.",
    )
    parser.add_argument(
        "--manifest",
        default="data/levels.json",
        help="Path to levels manifest (default: data/levels.json).",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    manifest_path = Path(args.manifest)
    if not manifest_path.is_absolute():
        manifest_path = (repo_root / manifest_path).resolve()

    all_errors: list[str] = []

    manifest_errors, ready_entries = validate_manifest(manifest_path, repo_root)
    all_errors.extend(manifest_errors)
    if not manifest_errors:
        print(f"[OK] {manifest_path.relative_to(repo_root)} ({len(ready_entries)} ready level(s))")

    if args.banks:
        for raw_path in args.banks:
            bpath = Path(raw_path)
            if not bpath.is_absolute():
                bpath = (repo_root / bpath).resolve()
            berrs, stats = validate_bank_file(bpath)
            all_errors.extend(berrs)
            if not berrs:
                print(
                    f"[OK] {raw_path} "
                    f"(questions={stats['questionCount']}, grammar={stats['grammarCount']}, "
                    f"sets={stats['setCount']}, passages={stats['passageCount']})"
                )
    else:
        for lid, bpath, declared_stats in ready_entries:
            berrs, actual_stats = validate_bank_file(bpath, expected_level=lid)
            all_errors.extend(berrs)
            for skey in ("questionCount", "grammarCount", "setCount"):
                if skey in declared_stats and declared_stats[skey] != actual_stats[skey]:
                    all_errors.append(
                        f"{manifest_path}: level '{lid}' stats.{skey}={declared_stats[skey]} "
                        f"does not match bank actual {actual_stats[skey]}"
                    )
            if not berrs:
                try:
                    rel_display = str(bpath.relative_to(repo_root))
                except ValueError:
                    rel_display = str(bpath)
                print(
                    f"[OK] {rel_display} "
                    f"(questions={actual_stats['questionCount']}, grammar={actual_stats['grammarCount']}, "
                    f"sets={actual_stats['setCount']}, passages={actual_stats['passageCount']})"
                )

    if all_errors:
        print(f"\n[FAIL] Found {len(all_errors)} validation error(s):", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\nAll validations passed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
