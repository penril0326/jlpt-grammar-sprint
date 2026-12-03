#!/usr/bin/env python3
"""Validate per-lesson study files, build course.json, render Markdown docs, and sync levels.json."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

# Reuse validation helpers from validate_bank.py in the same directory
sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate_bank import (  # noqa: E402
    check_ruby_syntax,
    is_non_empty_str,
    validate_bank_file,
    validate_manifest,
)

EXPECTED_LESSON_COUNTS: dict[str, int] = {
    "n5": 15,
    "n4": 15,
    "n3": 10,
    "n2": 10,
}

DEFAULT_LEVELS = ("n5", "n4", "n3", "n2")
RUBY_RE = re.compile(r"\{([^{}|]+)\|([^{}|]+)\}")


def ruby_to_readable(text: str) -> str:
    """Convert {漢字|かな} to readable Markdown form 漢字（かな）."""
    if not text:
        return ""
    return RUBY_RE.sub(r"\1（\2）", text)


def escape_md_cell(text: str) -> str:
    """Escape pipe characters and newlines for Markdown table cells."""
    return text.replace("|", "\\|").replace("\n", " ").strip()


def validate_lesson_data(
    data: Any,
    expected_level: str,
    expected_lesson: int,
    file_label: str,
    seen_grammar_ids: set[str],
    seen_vocab_ids: set[str],
) -> list[str]:
    errors: list[str] = []
    if not isinstance(data, dict):
        return [f"{file_label}: root must be a JSON object"]

    if data.get("schemaVersion") != 1:
        errors.append(f"{file_label}: schemaVersion must be 1")
    if data.get("level") != expected_level:
        errors.append(f"{file_label}: level {data.get('level')!r} != expected {expected_level!r}")
    lesson_num = data.get("lesson")
    if isinstance(lesson_num, bool) or lesson_num != expected_lesson:
        errors.append(f"{file_label}: lesson {lesson_num!r} != expected {expected_lesson}")

    for field in ("title", "title_zh"):
        val = data.get(field)
        if not is_non_empty_str(val):
            errors.append(f"{file_label}.{field}: must be a non-empty string")
        else:
            check_ruby_syntax(val, f"{file_label}.{field}", errors)

    objectives = data.get("objectives")
    if not isinstance(objectives, list) or not objectives:
        errors.append(f"{file_label}.objectives: must be a non-empty list")
    else:
        for oi, obj in enumerate(objectives):
            if not is_non_empty_str(obj):
                errors.append(f"{file_label}.objectives[{oi}]: must be a non-empty string")
            else:
                check_ruby_syntax(obj, f"{file_label}.objectives[{oi}]", errors)

    # grammar
    grammar = data.get("grammar")
    if not isinstance(grammar, list) or not grammar:
        errors.append(f"{file_label}.grammar: must be a non-empty list")
    else:
        for gi, g in enumerate(grammar):
            gpath = f"{file_label}.grammar[{gi}]"
            if not isinstance(g, dict):
                errors.append(f"{gpath}: must be an object")
                continue
            gid = g.get("id")
            if is_non_empty_str(gid):
                gpath = f"{file_label}.grammar[{gid}]"
                if gid in seen_grammar_ids:
                    errors.append(f"{gpath}: duplicate grammar id across level")
                else:
                    seen_grammar_ids.add(gid)
            else:
                errors.append(f"{gpath}.id: must be a non-empty string")

            if isinstance(g.get("lesson"), bool) or g.get("lesson") != expected_lesson:
                errors.append(f"{gpath}.lesson: {g.get('lesson')!r} != {expected_lesson}")

            for key in ("pattern", "pattern_ruby", "connection", "meaning", "explanation"):
                val = g.get(key)
                if not is_non_empty_str(val):
                    errors.append(f"{gpath}.{key}: must be a non-empty string")
                else:
                    check_ruby_syntax(val, f"{gpath}.{key}", errors)

            notes = g.get("notes")
            if not isinstance(notes, str):
                errors.append(f"{gpath}.notes: must be a string (use \"\" if empty)")
            else:
                check_ruby_syntax(notes, f"{gpath}.notes", errors)

            examples = g.get("examples")
            if not isinstance(examples, list) or not examples:
                errors.append(f"{gpath}.examples: must be a non-empty list")
            else:
                for ei, ex in enumerate(examples):
                    epath = f"{gpath}.examples[{ei}]"
                    if not isinstance(ex, dict):
                        errors.append(f"{epath}: must be an object")
                        continue
                    for ekey in ("jp", "zh"):
                        eval_ = ex.get(ekey)
                        if not is_non_empty_str(eval_):
                            errors.append(f"{epath}.{ekey}: must be a non-empty string")
                        else:
                            check_ruby_syntax(eval_, f"{epath}.{ekey}", errors)

    # vocabulary
    vocab = data.get("vocabulary")
    if not isinstance(vocab, list) or not vocab:
        errors.append(f"{file_label}.vocabulary: must be a non-empty list")
    else:
        for vi, v in enumerate(vocab):
            vpath = f"{file_label}.vocabulary[{vi}]"
            if not isinstance(v, dict):
                errors.append(f"{vpath}: must be an object")
                continue
            vid = v.get("id")
            if is_non_empty_str(vid):
                vpath = f"{file_label}.vocabulary[{vid}]"
                if vid in seen_vocab_ids:
                    errors.append(f"{vpath}: duplicate vocabulary id across level")
                else:
                    seen_vocab_ids.add(vid)
            else:
                errors.append(f"{vpath}.id: must be a non-empty string")

            if isinstance(v.get("lesson"), bool) or v.get("lesson") != expected_lesson:
                errors.append(f"{vpath}.lesson: {v.get('lesson')!r} != {expected_lesson}")

            for key in ("word", "reading", "word_ruby", "pos", "meaning"):
                val = v.get(key)
                if not is_non_empty_str(val):
                    errors.append(f"{vpath}.{key}: must be a non-empty string")
                else:
                    check_ruby_syntax(val, f"{vpath}.{key}", errors)

            examples = v.get("examples")
            if not isinstance(examples, list) or not (1 <= len(examples) <= 2):
                count = len(examples) if isinstance(examples, list) else type(examples).__name__
                errors.append(f"{vpath}.examples: must be a list of 1..2 examples (got {count})")
            else:
                for ei, ex in enumerate(examples):
                    epath = f"{vpath}.examples[{ei}]"
                    if not isinstance(ex, dict):
                        errors.append(f"{epath}: must be an object")
                        continue
                    for ekey in ("jp", "zh"):
                        eval_ = ex.get(ekey)
                        if not is_non_empty_str(eval_):
                            errors.append(f"{epath}.{ekey}: must be a non-empty string")
                        else:
                            check_ruby_syntax(eval_, f"{epath}.{ekey}", errors)

    return errors


def build_course_for_level(
    repo_root: Path,
    level: str,
    check_only: bool = False,
) -> tuple[list[str], dict[str, Any] | None]:
    errors: list[str] = []
    lessons_dir = repo_root / "data" / level / "lessons"
    if not lessons_dir.is_dir():
        return [f"data/{level}/lessons: directory not found"], None

    expected_count = EXPECTED_LESSON_COUNTS.get(level)
    if expected_count is None:
        lesson_files = sorted(lessons_dir.glob("lesson-*.json"))
        expected_count = len(lesson_files)
        if expected_count == 0:
            return [f"data/{level}/lessons: no lesson-*.json files found"], None

    expected_names = {f"lesson-{i:02d}.json" for i in range(1, expected_count + 1)}
    actual_names = {p.name for p in lessons_dir.glob("lesson-*.json")}
    extra_names = sorted(actual_names - expected_names)
    if extra_names:
        errors.append(f"data/{level}/lessons: unexpected extra lesson file(s): {extra_names}")

    lessons: list[dict[str, Any]] = []
    seen_grammar_ids: set[str] = set()
    seen_vocab_ids: set[str] = set()

    for i in range(1, expected_count + 1):
        fname = f"lesson-{i:02d}.json"
        fpath = lessons_dir / fname
        label = f"data/{level}/lessons/{fname}"
        if not fpath.is_file():
            errors.append(f"{label}: missing expected lesson file")
            continue
        try:
            ldata = json.loads(fpath.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"{label}: invalid JSON ({exc})")
            continue

        lerrs = validate_lesson_data(
            ldata,
            expected_level=level,
            expected_lesson=i,
            file_label=label,
            seen_grammar_ids=seen_grammar_ids,
            seen_vocab_ids=seen_vocab_ids,
        )
        errors.extend(lerrs)
        if not lerrs:
            lessons.append(ldata)

    if errors:
        return errors, None

    lessons.sort(key=lambda item: item["lesson"])
    grammar_count = sum(len(item["grammar"]) for item in lessons)
    vocab_count = sum(len(item["vocabulary"]) for item in lessons)

    course = {
        "schemaVersion": 1,
        "level": level,
        "lessonCount": len(lessons),
        "grammarCount": grammar_count,
        "vocabCount": vocab_count,
        "lessons": lessons,
    }

    if not check_only:
        out_path = repo_root / "data" / level / "course.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(course, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return [], course


def render_grammar_markdown(course: dict[str, Any]) -> str:
    lv = course["level"].upper()
    lines: list[str] = [
        f"# JLPT {lv} 完整文法與例句教材",
        "",
        f"> 本教材共收錄 **{course['lessonCount']} 課**、**{course['grammarCount']} 個核心文法點**（含完整接續方式、繁體中文詳解、補充提示與例句讀音）。",
        "",
        "## 目錄",
        "",
    ]

    for lesson in course["lessons"]:
        num = lesson["lesson"]
        title_clean = RUBY_RE.sub(r"\1", lesson["title"])
        lines.append(
            f"- 第 {num} 課：{title_clean}（{lesson['title_zh']}）— {len(lesson['grammar'])} 個文法點"
        )

    lines.append("")

    for lesson in course["lessons"]:
        num = lesson["lesson"]
        lines.extend(
            [
                "---",
                "",
                f"## 第 {num} 課：{ruby_to_readable(lesson['title'])}",
                f"*{lesson['title_zh']}*",
                "",
                "### 學習目標",
                "",
            ]
        )
        for obj in lesson["objectives"]:
            lines.append(f"- {ruby_to_readable(obj)}")
        lines.append("")

        for g in lesson["grammar"]:
            lines.extend(
                [
                    f"### `{g['id']}` {ruby_to_readable(g['pattern_ruby'])}",
                    "",
                    f"- **中文語意**：{g['meaning']}",
                    f"- **接續方式**：{ruby_to_readable(g['connection'])}",
                    f"- **詳細解說**：{ruby_to_readable(g['explanation'])}",
                ]
            )
            if g.get("notes", "").strip():
                lines.append(f"- **補充提示**：{ruby_to_readable(g['notes'])}")
            lines.append("- **例句**：")
            for idx, ex in enumerate(g["examples"], 1):
                lines.append(f"  {idx}. {ruby_to_readable(ex['jp'])}")
                lines.append(f"     - {ex['zh']}")
            lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_vocab_markdown(course: dict[str, Any]) -> str:
    lv = course["level"].upper()
    lines: list[str] = [
        f"# JLPT {lv} 完整單字與例句教材",
        "",
        f"> 本教材共收錄 **{course['lessonCount']} 課**、**{course['vocabCount']} 個核心單字**，每個單字皆附假名讀音、詞性、繁體中文釋義與 1〜2 句完整上下文例句。",
        "",
        "## 目錄",
        "",
    ]

    for lesson in course["lessons"]:
        num = lesson["lesson"]
        title_clean = RUBY_RE.sub(r"\1", lesson["title"])
        lines.append(
            f"- 第 {num} 課：{title_clean}（{lesson['title_zh']}）— {len(lesson['vocabulary'])} 個單字"
        )

    lines.append("")

    for lesson in course["lessons"]:
        num = lesson["lesson"]
        lines.extend(
            [
                "---",
                "",
                f"## 第 {num} 課：{ruby_to_readable(lesson['title'])}",
                f"*{lesson['title_zh']}*",
                "",
                "### 單字速覽表",
                "",
                "| 編號 | 單字 | 讀音 | 詞性 | 中文意思 |",
                "| :---: | :--- | :--- | :---: | :--- |",
            ]
        )
        for v in lesson["vocabulary"]:
            lines.append(
                f"| `{escape_md_cell(v['id'])}` | {escape_md_cell(v['word'])} | "
                f"{escape_md_cell(v['reading'])} | {escape_md_cell(v['pos'])} | "
                f"{escape_md_cell(v['meaning'])} |"
            )

        lines.extend(["", "### 逐字詳解與例句", ""])
        for v in lesson["vocabulary"]:
            heading_word = (
                f"{v['word']}（{v['reading']}）"
                if v["word"] != v["reading"]
                else v["word"]
            )
            lines.append(f"- **`{v['id']}` {heading_word}** `[{v['pos']}]` — {v['meaning']}")
            for idx, ex in enumerate(v["examples"], 1):
                lines.append(f"  {idx}. {ruby_to_readable(ex['jp'])}  ")
                lines.append(f"     {ex['zh']}")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_bank_markdown(bank: dict[str, Any]) -> str:
    lv = bank["level"].upper()
    meta = bank["meta"]
    sets = bank["sets"]
    passages = bank.get("passages", {})
    questions = bank["questions"]

    by_set: dict[Any, list[dict[str, Any]]] = {}
    for q in questions:
        by_set.setdefault(q["set"], []).append(q)

    lines: list[str] = [
        f"# JLPT {lv} 模擬試題與詳細解析（全 {len(questions)} 題）",
        "",
        f"> {meta['subtitle']}｜{meta['badge']}",
        "",
    ]

    if meta.get("notices"):
        lines.append("## 學習與應試提醒")
        lines.append("")
        for notice in meta["notices"]:
            lines.append(f"- **{notice['title']}**：{ruby_to_readable(notice['body'])}")
        lines.append("")

    # Quick Answer Key
    lines.extend(["## 快速對答案總表", ""])
    for s in sets:
        s_qs = by_set.get(s["set_id"], [])
        lines.append(f"### {s['title']}")
        ans_items = [f"**{q['num']}**: {q['answer'] + 1}" for q in s_qs]
        lines.append(" | ".join(ans_items))
        lines.append("")

    # Full questions & explanations by set
    lines.extend(["---", "", "## 逐回試題與詳細解析", ""])
    for s in sets:
        s_qs = by_set.get(s["set_id"], [])
        lines.extend(
            [
                f"### {s['title']}",
                f"*{s['subtitle']}｜建議作答時間：{s['recommended_time_min']} 分鐘*",
                "",
            ]
        )
        rendered_passages: set[str] = set()
        for q in s_qs:
            if q["type"] == "cloze":
                pid = q["passage_id"]
                if pid not in rendered_passages and pid in passages:
                    rendered_passages.add(pid)
                    p = passages[pid]
                    lines.extend(
                        [
                            f"#### 📖 閱讀短文（`{pid}`）：{ruby_to_readable(p['title'])}",
                            "",
                            ruby_to_readable(p["body"]),
                            "",
                            f"> **全文中譯**：{p['full_translation']}",
                            "",
                        ]
                    )

            lesson_tag = f"第 {q['lesson']} 課" if q.get("lesson") is not None else ""
            pattern_str = ruby_to_readable(q["grammar_pattern_ruby"])
            header_parts = [part for part in (q["section"], lesson_tag, pattern_str) if part]
            lines.append(f"#### `{q['id']}` 第 {q['num']} 題（{'｜'.join(header_parts)}）")
            lines.append(f"- **題目**：{ruby_to_readable(q['prompt'])}")
            opts_str = " ／ ".join(
                f"{idx + 1}. {ruby_to_readable(opt)}" for idx, opt in enumerate(q["options"])
            )
            lines.append(f"- **選項**：{opts_str}")
            lines.append(
                f"- **正解**：**{q['answer'] + 1}. {ruby_to_readable(q['options'][q['answer']])}**"
            )
            if q["type"] == "star_order" and q.get("assembled_ruby"):
                lines.append(f"- **完整重組句**：{ruby_to_readable(q['assembled_ruby'])}")
            lines.append(f"- **中譯**：{q['translation']}")
            lines.append("- **解析**：")
            for exp_line in q["explanation"].splitlines():
                if exp_line.strip():
                    lines.append(f"  - {ruby_to_readable(exp_line.strip())}")
            lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_docs_for_level(repo_root: Path, level: str) -> tuple[list[str], list[Path]]:
    errors: list[str] = []
    written: list[Path] = []
    lv_upper = level.upper()
    docs_dir = repo_root / "docs" / level
    course_path = repo_root / "data" / level / "course.json"
    bank_path = repo_root / "data" / level / "bank.json"

    if not course_path.is_file() and not bank_path.is_file():
        return [f"docs/{level}: neither course.json nor bank.json found"], []

    docs_dir.mkdir(parents=True, exist_ok=True)

    if course_path.is_file():
        try:
            course = json.loads(course_path.read_text(encoding="utf-8"))
        except Exception as exc:
            return [f"{course_path}: invalid JSON ({exc})"], []

        if level == "n2":
            grammar_name = "N2_完整文法與例句教材.md"
            vocab_name = "N2_完整單字與例句教材.md"
        else:
            grammar_name = f"01_{lv_upper}_完整文法與例句教材.md"
            vocab_name = f"02_{lv_upper}_完整單字與例句教材.md"

        g_out = docs_dir / grammar_name
        g_out.write_text(render_grammar_markdown(course), encoding="utf-8")
        written.append(g_out)

        v_out = docs_dir / vocab_name
        v_out.write_text(render_vocab_markdown(course), encoding="utf-8")
        written.append(v_out)

    if bank_path.is_file():
        berrs, _ = validate_bank_file(bank_path, expected_level=level)
        if berrs:
            errors.extend(berrs)
        else:
            bank = json.loads(bank_path.read_text(encoding="utf-8"))
            if level == "n2":
                bank_name = f"N2_全真模擬試題與詳解_{len(bank['questions'])}題.md"
            else:
                bank_name = f"03_{lv_upper}_模擬試題與詳解.md"
            b_out = docs_dir / bank_name
            b_out.write_text(render_bank_markdown(bank), encoding="utf-8")
            written.append(b_out)

    return errors, written


def sync_manifest(repo_root: Path, target_levels: set[str] | None = None) -> list[str]:
    manifest_path = repo_root / "data" / "levels.json"
    if not manifest_path.is_file():
        return [f"{manifest_path}: file not found"]

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"{manifest_path}: invalid JSON ({exc})"]

    errors: list[str] = []
    for lv_entry in manifest.get("levels", []):
        lid = lv_entry.get("id")
        if not is_non_empty_str(lid):
            continue
        if target_levels is not None and lid not in target_levels:
            continue

        bank_path = repo_root / "data" / lid / "bank.json"
        course_path = repo_root / "data" / lid / "course.json"

        if not bank_path.is_file():
            continue

        berrs, bstats = validate_bank_file(bank_path, expected_level=lid)
        if berrs:
            errors.extend(berrs)
            continue

        bank = json.loads(bank_path.read_text(encoding="utf-8"))
        stats: dict[str, int] = {
            "questionCount": bstats["questionCount"],
            "grammarCount": bstats["grammarCount"],
            "setCount": bstats["setCount"],
        }

        lv_entry["status"] = "ready"
        lv_entry["dataUrl"] = f"./data/{lid}/bank.json"

        if course_path.is_file():
            try:
                course = json.loads(course_path.read_text(encoding="utf-8"))
            except Exception as exc:
                errors.append(f"{course_path}: invalid JSON ({exc})")
                continue
            lv_entry["courseUrl"] = f"./data/{lid}/course.json"
            stats["vocabCount"] = int(course["vocabCount"])
            stats["lessonCount"] = int(course["lessonCount"])
        else:
            lv_entry.pop("courseUrl", None)

        lv_entry["stats"] = stats

        # Refresh tagline if it still carries a placeholder coming-soon note
        if "準備中" in lv_entry.get("tagline", "") or not lv_entry.get("tagline"):
            if "lessonCount" in stats:
                lv_entry["tagline"] = (
                    f"{stats['lessonCount']} 課完整文法單字教材 ＋ {stats['setCount']} 回模擬刷題（{stats['questionCount']} 題）"
                )
            else:
                lv_entry["tagline"] = bank["meta"]["subtitle"]

    if errors:
        return errors

    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Re-validate the updated manifest and all ready banks
    merrs, ready_entries = validate_manifest(manifest_path, repo_root)
    errors.extend(merrs)
    for lid, bpath, _ in ready_entries:
        berrs, _ = validate_bank_file(bpath, expected_level=lid)
        errors.extend(berrs)

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build and validate JLPT course.json, render Markdown docs, and sync data/levels.json."
    )
    parser.add_argument(
        "--root",
        default=None,
        help="Repository root directory (default: parent directory of tools/).",
    )
    parser.add_argument(
        "--levels",
        nargs="+",
        default=list(DEFAULT_LEVELS),
        help="Levels to process (default: n5 n4 n3 n2).",
    )
    parser.add_argument(
        "--build",
        action="store_true",
        help="Validate lessons and build data/<level>/course.json.",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Validate data/<level>/lessons/lesson-*.json without writing course.json.",
    )
    parser.add_argument(
        "--render-docs",
        action="store_true",
        help="Render Markdown study & mock-exam docs into docs/<level>/.",
    )
    parser.add_argument(
        "--sync-manifest",
        action="store_true",
        help="Update data/levels.json with ready levels, courseUrl, and stats.",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Run course build, --render-docs, and --sync-manifest together.",
    )
    args = parser.parse_args()

    repo_root = (
        Path(args.root).resolve()
        if args.root
        else Path(__file__).resolve().parent.parent
    )

    do_render = args.render_docs or args.all
    do_sync = args.sync_manifest or args.all
    do_build = args.build or args.all or args.check_only or (not args.render_docs and not args.sync_manifest)

    all_errors: list[str] = []

    if do_build:
        for lv in args.levels:
            errs, course = build_course_for_level(repo_root, lv, check_only=args.check_only)
            all_errors.extend(errs)
            if not errs and course is not None:
                action = "CHECKED" if args.check_only else "BUILT"
                print(
                    f"[{action}] data/{lv}/course.json "
                    f"(lessons={course['lessonCount']}, grammar={course['grammarCount']}, vocab={course['vocabCount']})"
                )

    if do_render and not all_errors:
        for lv in args.levels:
            errs, written = render_docs_for_level(repo_root, lv)
            all_errors.extend(errs)
            for p in written:
                try:
                    rel = p.relative_to(repo_root)
                except ValueError:
                    rel = p
                print(f"[DOCS] {rel}")

    if do_sync and not all_errors:
        errs = sync_manifest(repo_root, target_levels=set(args.levels))
        all_errors.extend(errs)
        if not errs:
            print("[SYNC] data/levels.json updated and validated.")

    if all_errors:
        print(f"\n[FAIL] Found {len(all_errors)} error(s):", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\nDone!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
