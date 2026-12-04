#!/usr/bin/env python3
"""
Deterministic ETL Pipeline for 中考英语基础资源数据库 (zhongkao-english-datahub).

Inputs:
  1. /home/antigravity/yimwang1-bit/zhongkao-english-hub/data/taxonomy/question-types.json
  2. /home/antigravity/yimwang1-bit/zhongkao-english-hub/assets/question-types/...
  3. /home/antigravity/upload/FLTRP-2024-及义务教育主词表.xlsx

Outputs (in repo root):
  - assets/question-types/*.webp (Zhongkao-relevant sample images copied cleanly)
  - data/db/meta.json
  - data/db/exam_blueprint.json
  - data/db/question_types.json
  - data/db/vocab_canonical.json
  - data/db/vocab_occurrences.json
  - data/db/qa_issues.json
  - data/db/zhongkao_resources.sqlite
  - schema/vocab-canonical.schema.json
  - schema/question-type.schema.json
  - schema/exam-paper.schema.json
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sqlite3
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path("/home/antigravity/yimwang1-bit/zhongkao-english-datahub")
SOURCE_HUB = Path("/home/antigravity/yimwang1-bit/zhongkao-english-hub")
SOURCE_QTYPES = SOURCE_HUB / "data/taxonomy/question-types.json"
SOURCE_XLSX = Path("/home/antigravity/upload/FLTRP-2024-及义务教育主词表.xlsx")

DB_DIR = REPO_ROOT / "data/db"
SCHEMA_DIR = REPO_ROOT / "schema"
ASSETS_QTYPE_DIR = REPO_ROOT / "assets/question-types"

# Canonical POS mapping for all 36 observed raw values
POS_MAP: dict[str, list[str]] = {
    "noun": ["n."],
    "名词": ["n."],
    "n.": ["n."],
    "adjective": ["adj."],
    "形容词": ["adj."],
    "adj.": ["adj."],
    "verb": ["v."],
    "动词": ["v."],
    "v.": ["v."],
    "adverb": ["adv."],
    "副词": ["adv."],
    "adv.": ["adv."],
    "pronoun": ["pron."],
    "代词": ["pron."],
    "pron.": ["pron."],
    "preposition": ["prep."],
    "介词": ["prep."],
    "prep.": ["prep."],
    "conjunction": ["conj."],
    "连词": ["conj."],
    "conj.": ["conj."],
    "determiner": ["det."],
    "det.": ["det."],
    "冠词": ["art."],
    "number": ["num."],
    "numeral": ["num."],
    "情态动词": ["modal"],
    "感叹词": ["int."],
    "称谓": ["title"],
    "phrase": ["phrase"],
    "phrasal verb": ["phrasal_v."],
    "介词短语": ["prep_phrase"],
    "形容词／名词": ["adj.", "n."],
    "感叹词／名词": ["int.", "n."],
    "名词／动词": ["n.", "v."],
    "名词／形容词": ["n.", "adj."],
}

# Double-check audit metadata for all 12 grade 7-9 question types in source question-types.json
QTYPE_AUDIT: dict[str, dict] = {
    "w_read_grammar_cloze": {
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_01_grammar_cloze",
        "audit_status": "needs_review",
        "audit_verdict": "题型完全对标 · 样题偏七年级基础",
        "audit_notes": (
            "题型结构（10×1=10分，语篇三选一）完全符合广东/佛山中考笔试第一大题标准。"
            "但当前内置渲染样题（As a child, I love playing the piano）语法与词汇难度偏七年级基础，"
            "后续接入近 3–5 年广东中考真题卷时建议替换为标准九年级中考真题样卷。"
        ),
        "recommended_action": "保留为广东中考核心题型；后续挂接历年中考真题语篇。",
    },
    "w_read_semantic_cloze": {
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_02_semantic_cloze",
        "audit_status": "needs_review",
        "audit_verdict": "题型完全对标 · 样题偏七年级基础",
        "audit_notes": (
            "题型结构（10×1=10分，语篇四选一）完全符合广东/佛山中考笔试第二大题标准。"
            "当前渲染样题（Eddie loves playing football）难度偏七年级叙事短文，"
            "题型模板本身干净可用，待后续补充中考真题级语篇。"
        ),
        "recommended_action": "保留为广东中考核心题型；后续挂接历年中考真题语篇。",
    },
    "w_read_comprehension": {
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_03_reading_comp",
        "audit_status": "needs_review",
        "audit_verdict": "核心题型 · 样题仅含 A 篇（缺 B/C 篇）",
        "audit_notes": (
            "广东中考第三大题为 15×2=30 分，由 A 篇应用文（5题四选一）+ B 篇说明/记叙（5题四选一）"
            "+ C 篇配对阅读（5题左栏需求配右栏7项）组成。当前渲染样题仅包含 1 篇 5 题的图表阅读（A 篇形态），"
            "缺少 B 篇深层阅读样题以及广东特有的 C 篇信息配对子模板。"
        ),
        "recommended_action": "保留为广东中考核心题型；建议拆分子模板（A应用文 / B深层阅读 / C配对阅读）。",
    },
    "w_read_word_cloze_12to10": {
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_04_word_cloze",
        "audit_status": "verified",
        "audit_verdict": "完全对标 2023+ 新版广东中考",
        "audit_notes": (
            "2023 年起广东省中考短文填空由“无提示10空”升级为“12选10选词变形”（10×1.5=15分，2词多余）。"
            "当前题型定义、答题规范与渲染样题（12词方框 + 10空）完全一致，可直接作为引擎标准模板。"
        ),
        "recommended_action": "审核通过，直接纳入核心引擎底座。",
    },
    "w_write_mindmap_essay": {
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_05b_essay",
        "audit_status": "verified",
        "audit_verdict": "完全对标广东中考主流作文",
        "audit_notes": (
            "思维导图类书面表达（约80词，15分）是近年广东中考笔试第五大题 B 节的主流命题形式。"
            "当前模板含题干情境、思维导图分支结构与评分要点，格式完整。"
        ),
        "recommended_action": "审核通过，直接纳入核心引擎底座。",
    },
    "w_write_guided_passage": {
        "zhongkao_tier": "extension_or_non_core",
        "blueprint_slot_id": "gd_w_05b_essay",
        "audit_status": "verified",
        "audit_verdict": "书面表达备选变体（文字要点提示）",
        "audit_notes": (
            "属于广东中考书面表达（15分）的传统文字要点提示变体（无思维导图，改以中文分点列出内容要点）。"
            "在广东各地模拟卷及部分年份真题中仍可能出现，建议归为作文二级变体，不重复计入 90 分总分。"
        ),
        "recommended_action": "作为作文变体保留，与思维导图类共享同一试卷槽位。",
    },
    "w_read_sentence_restore": {
        "zhongkao_tier": "extension_or_non_core",
        "blueprint_slot_id": None,
        "audit_status": "needs_review",
        "audit_verdict": "新题型 / 外省中考常见（非广东常规 C 篇）",
        "audit_notes": (
            "七选五/还原句子（5×2=10分）广泛见于全国多省中考及佛山部分期中/模拟新题型练习，"
            "但现行广东省中考统考 C 篇常规仍以“配对阅读”为主。是否纳入你的中考核心库需明确口径。"
        ),
        "recommended_action": "默认归入“扩展/新题型”，可在工作台一键切换是否纳入主库。",
    },
    "w_read_mcq_basic": {
        "zhongkao_tier": "extension_or_non_core",
        "blueprint_slot_id": None,
        "audit_status": "mismatch",
        "audit_verdict": "非中考标准（三选一 · 小升初/七上过渡）",
        "audit_notes": (
            "虽然原表 grades 标了 [6, 7, 8, 9]，但渲染样题为“C 节：阅读选择（三选一，5×2=10分）”，"
            "文章长度与题干（Martin is making a plan for the winter holiday）明显是小学六年级/小升初过渡题型，"
            "不是中考四选一阅读理解。建议移出中考核心题型库。"
        ),
        "recommended_action": "建议移出中考核心库（仅作归档参考）。",
    },
    "w_gram_sentence_mcq": {
        "zhongkao_tier": "extension_or_non_core",
        "blueprint_slot_id": None,
        "audit_status": "mismatch",
        "audit_verdict": "旧中考题型（广东 2020 年已取消单选）· 无渲染样题",
        "audit_notes": (
            "原表 grades 标了 [5, 6, 9] 且无结构化 renderedSample。"
            "广东省中考早在 2020 年就取消了传统单句单项选择，统一改为语篇《语法选择》。"
            "除非要兼顾外省中考或单句语法刷题，否则不应算入现行广东/佛山中考正式题型。"
        ),
        "recommended_action": "建议移出广东中考正式题型（如需做单句语法训练，可标为专项练习型）。",
    },
    "l_gram_dialog_pic_3": {
        "zhongkao_tier": "gd_paper_listening",
        "blueprint_slot_id": None,
        "audit_status": "mismatch",
        "audit_verdict": "广东纸笔听力（非佛山人机听说）· 标题与题型名冲突",
        "audit_notes": (
            "① 考制差异：佛山中考实行人机对话听说（30分：模仿朗读+信息获取+转述询问），不考纸笔听力；"
            "本题属于非听说地市的广东省统考纸笔听力（或初一/初二期中期末纸笔卷）。\n"
            "② 内部字段冲突：displayName 为「听对话选图片」，但 renderedSample 标题写的是「A. 听单句话」，"
            "清洗时需统一口径。"
        ),
        "recommended_action": "明确你的目标考区：若只做佛山中考则归入纸笔听力归档；若覆盖广东全省则修正标题并保留。",
    },
    "l_gram_monologue": {
        "zhongkao_tier": "gd_paper_listening",
        "blueprint_slot_id": None,
        "audit_status": "needs_review",
        "audit_verdict": "广东纸笔听力（非佛山人机听说）",
        "audit_notes": (
            "属于广东省统考纸笔听力 C 节「听独白」（10×1=10分，或2023后新版听短文），"
            "在佛山中考人机对话听说中并不以此纸笔形态出现，但在非听说地市及期中期末笔试卷中常见。"
        ),
        "recommended_action": "按考区决定保留级别（佛山考区归为非机考听力，广东全省考区归为核心听力）。",
    },
    "l_vocab_info_form": {
        "zhongkao_tier": "gd_paper_listening",
        "blueprint_slot_id": None,
        "audit_status": "needs_review",
        "audit_verdict": "广东纸笔听力（非佛山人机听说）",
        "audit_notes": (
            "属于广东省统考纸笔听力 D 节「听填信息」（5×1=5分，短文信息卡填空）。"
            "同样属于纸笔听力体系，而非佛山人机对话听说考试题型。"
        ),
        "recommended_action": "按考区决定保留级别；与佛山听说考试分开建模。",
    },
}

# Missing Zhongkao core slots that exist in Foshan/Guangdong 120-pt standard but are absent from question-types.json
MISSING_PLACEHOLDERS: list[dict] = [
    {
        "id": "w_read_answer_questions",
        "order": 91,
        "modality": "written",
        "skill": "reading",
        "excel_name": None,
        "display_name": "读写综合 · A. 回答问题",
        "grades": [7, 8, 9],
        "interaction_pattern": "short_answer",
        "ui_tag": "短文问答题（5×2=10分）",
        "zhongkao_tier": "gd_written_core",
        "blueprint_slot_id": "gd_w_05a_answer_questions",
        "audit_status": "missing_sample",
        "audit_verdict": "关键缺口 · 广东中考必考 10 分但原题型库未建档",
        "audit_notes": (
            "广东中考笔试第五大题「读写综合」共 25 分，包含 A 节回答问题（5×2=10分）+ B 节书面表达（15分）。"
            "原公立 1–9 题型库仅建了 B 节书面表达，缺失 A 节回答问题。现已自动补建标准占位，待后续录入真题样题。"
        ),
        "recommended_action": "必须保留在广东中考笔试核心库，后续补录 1 篇标准真题样题与评分红线。",
        "summary": "阅读约 220 词主题短文，用完整句子或规范短语回答 5 个细节/主旨问题（5×2=10分），衔接后续同主题作文。",
        "format_spec": {
            "itemCount": "5 题 × 2 分 = 10 分",
            "response": "英文简答 / 完整句子作答",
            "examRole": "广东中考笔试第五大题 A 节",
        },
        "sample_image": None,
        "rendered_sample": None,
        "source_origin": "blueprint_gap_placeholder",
    },
    {
        "id": "ls_fs_imitation",
        "order": 92,
        "modality": "listening_speaking",
        "skill": "speaking",
        "excel_name": None,
        "display_name": "佛山听说 · 模仿朗读",
        "grades": [7, 8, 9],
        "interaction_pattern": "read_aloud",
        "ui_tag": "人机对话朗读（6分）",
        "zhongkao_tier": "fs_listening_speaking_core",
        "blueprint_slot_id": "fs_ls_01_imitation",
        "audit_status": "missing_sample",
        "audit_verdict": "佛山考区必考 · 原题型库未建档",
        "audit_notes": (
            "佛山中考英语听说考试第一题（6分）：先听示范朗读并默读，再在规定时间内完成约 90 词短文朗读。"
            "原 41 题型库来自公立纸笔卷体系，未覆盖人机对话听说。"
        ),
        "recommended_action": "若以佛山中考 120 分为标准，需保留此占位并补充音频/文本样题。",
        "summary": "考查语音语调、意群停顿、连读弱读及尾音（-s/-ed）清晰度，要求流畅无回读卡顿。",
        "format_spec": {
            "itemCount": "1 篇短文 = 6 分",
            "response": "人机对话口语朗读录音",
            "examRole": "佛山中考听说考试第一大题",
        },
        "sample_image": None,
        "rendered_sample": None,
        "source_origin": "blueprint_gap_placeholder",
    },
    {
        "id": "ls_fs_info_get",
        "order": 93,
        "modality": "listening_speaking",
        "skill": "listening_speaking",
        "excel_name": None,
        "display_name": "佛山听说 · 信息获取",
        "grades": [7, 8, 9],
        "interaction_pattern": "listen_speak_qa",
        "ui_tag": "听选信息 + 回答问题（12分）",
        "zhongkao_tier": "fs_listening_speaking_core",
        "blueprint_slot_id": "fs_ls_02_info_get",
        "audit_status": "missing_sample",
        "audit_verdict": "佛山考区必考 · 原题型库未建档",
        "audit_notes": (
            "佛山中考英语听说考试第二题（12分）：包含第一节听选信息（3段对话6问）与第二节听短文回答问题（4问）。"
            "原 41 题型库未建档，现已按佛山 120 分标准补建占位。"
        ),
        "recommended_action": "若以佛山中考 120 分为标准，需保留此占位并补充真题脚本。",
        "summary": "审清 5W1H 疑问词，听后快速口头作答关键信息且保持时态与语法准确。",
        "format_spec": {
            "itemCount": "听选 6 题 + 回答 4 题 = 12 分",
            "response": "人机对话口头作答",
            "examRole": "佛山中考听说考试第二大题",
        },
        "sample_image": None,
        "rendered_sample": None,
        "source_origin": "blueprint_gap_placeholder",
    },
    {
        "id": "ls_fs_retell_ask",
        "order": 94,
        "modality": "listening_speaking",
        "skill": "listening_speaking",
        "excel_name": None,
        "display_name": "佛山听说 · 信息转述及询问",
        "grades": [7, 8, 9],
        "interaction_pattern": "retell_and_ask",
        "ui_tag": "短文转述 + 中文提示提问（12分）",
        "zhongkao_tier": "fs_listening_speaking_core",
        "blueprint_slot_id": "fs_ls_03_retell_ask",
        "audit_status": "missing_sample",
        "audit_verdict": "佛山考区必考 · 原题型库未建档",
        "audit_notes": (
            "佛山中考英语听说考试第三题（12分）：含信息转述（8分，听短文速记并按思维导图第三人称转述）"
            "+ 询问信息（4分，按中文提示提出 2 个规范英文问句）。原 41 题型库未建档。"
        ),
        "recommended_action": "若以佛山中考 120 分为标准，需保留此占位并补充转述模板与样题。",
        "summary": "考查信息提取速记、第三人称与时态一致性转述，以及一般/特殊疑问句精准构造。",
        "format_spec": {
            "itemCount": "信息转述 8 分 + 询问 2 句 4 分 = 12 分",
            "response": "人机对话口头转述与提问",
            "examRole": "佛山中考听说考试第三大题",
        },
        "sample_image": None,
        "rendered_sample": None,
        "source_origin": "blueprint_gap_placeholder",
    },
]


def build_exam_blueprint() -> dict:
    return {
        "schema_version": "1.0.0",
        "exam_name": "广东省 / 佛山顺德中考英语 120 分制考试标准",
        "total_score": 120,
        "parts": [
            {
                "part_id": "part_1_fs_ls",
                "title": "Part I · 佛山英语听说考试（人机对话）",
                "score": 30,
                "weight_pct": 25.0,
                "exam_window": "每年约 4 月底（地市独立机考）",
                "note": "注：非听说地市采用广东省统考纸笔听力 30 分（对应题型库中 3 个纸笔听力题型）。",
                "slots": [
                    {
                        "slot_id": "fs_ls_01_imitation",
                        "section_no": "一",
                        "name": "模仿朗读",
                        "score": 6,
                        "item_count": 1,
                        "question_type_ids": ["ls_fs_imitation"],
                        "coverage_status": "missing_in_source_taxonomy",
                        "core_skills": ["语音语调", "连读弱读", "意群停顿"],
                    },
                    {
                        "slot_id": "fs_ls_02_info_get",
                        "section_no": "二",
                        "name": "信息获取（听选信息 + 回答问题）",
                        "score": 12,
                        "item_count": 10,
                        "question_type_ids": ["ls_fs_info_get"],
                        "coverage_status": "missing_in_source_taxonomy",
                        "core_skills": ["5W1H定位", "速听抓词", "口头完整作答"],
                    },
                    {
                        "slot_id": "fs_ls_03_retell_ask",
                        "section_no": "三",
                        "name": "信息转述及询问",
                        "score": 12,
                        "item_count": 3,
                        "question_type_ids": ["ls_fs_retell_ask"],
                        "coverage_status": "missing_in_source_taxonomy",
                        "core_skills": ["速记要点", "第三人称转述", "疑问句语序"],
                    },
                ],
            },
            {
                "part_id": "part_2_gd_written",
                "title": "Part II · 广东省中考统一笔试",
                "score": 90,
                "weight_pct": 75.0,
                "exam_window": "每年 6 月全省统一笔试",
                "note": "自 2023 年起，短文填空由无提示 10 空正式升级为 12 选 10 选词变形。",
                "slots": [
                    {
                        "slot_id": "gd_w_01_grammar_cloze",
                        "section_no": "一",
                        "name": "语法选择（语篇三选一）",
                        "score": 10,
                        "item_count": 10,
                        "question_type_ids": ["w_read_grammar_cloze"],
                        "coverage_status": "ready_sample_easy",
                        "core_skills": ["冠词/介词/代词", "时态语态", "非谓语与从句"],
                    },
                    {
                        "slot_id": "gd_w_02_semantic_cloze",
                        "section_no": "二",
                        "name": "完形填空（语篇四选一）",
                        "score": 10,
                        "item_count": 10,
                        "question_type_ids": ["w_read_semantic_cloze"],
                        "coverage_status": "ready_sample_easy",
                        "core_skills": ["语境复现", "词义辨析", "动词短语与逻辑"],
                    },
                    {
                        "slot_id": "gd_w_03_reading_comp",
                        "section_no": "三",
                        "name": "阅读理解（A应用文 + B说明记叙 + C配对阅读）",
                        "score": 30,
                        "item_count": 15,
                        "question_type_ids": ["w_read_comprehension"],
                        "coverage_status": "partial_missing_bc",
                        "core_skills": ["细节检索", "词义猜测", "推理主旨", "信息配对"],
                    },
                    {
                        "slot_id": "gd_w_04_word_cloze",
                        "section_no": "四",
                        "name": "短文填空（12选10选词变形）",
                        "score": 15,
                        "item_count": 10,
                        "question_type_ids": ["w_read_word_cloze_12to10"],
                        "coverage_status": "ready",
                        "core_skills": ["词性预判", "词形变化", "语法搭配"],
                    },
                    {
                        "slot_id": "gd_w_05a_answer_questions",
                        "section_no": "五-A",
                        "name": "读写综合 · A. 回答问题",
                        "score": 10,
                        "item_count": 5,
                        "question_type_ids": ["w_read_answer_questions"],
                        "coverage_status": "missing_in_source_taxonomy",
                        "core_skills": ["信息精准定位", "介词/时态规范", "代词转换"],
                    },
                    {
                        "slot_id": "gd_w_05b_essay",
                        "section_no": "五-B",
                        "name": "读写综合 · B. 书面表达",
                        "score": 15,
                        "item_count": 1,
                        "question_type_ids": ["w_write_mindmap_essay", "w_write_guided_passage"],
                        "coverage_status": "ready",
                        "core_skills": ["审题立意", "三段式结构", "语法零硬伤与高阶句式"],
                    },
                ],
            },
        ],
    }


def build_question_types() -> tuple[list[dict], int]:
    raw = json.loads(SOURCE_QTYPES.read_text(encoding="utf-8"))
    total_source_types = len(raw["types"])
    out: list[dict] = []

    for item in raw["types"]:
        tid = item["id"]
        grades = item.get("grades", [])
        if tid not in QTYPE_AUDIT:
            # Double-check we didn't miss any grade >= 7 type
            assert not any(g >= 7 for g in grades), f"Unhandled grade>=7 type: {tid}"
            continue

        audit = QTYPE_AUDIT[tid]
        sample_img_rel = None
        src_img = item.get("sampleImage")
        if src_img:
            src_img_path = SOURCE_HUB / src_img.lstrip("./")
            if src_img_path.exists():
                dest_name = src_img_path.name
                shutil.copy2(src_img_path, ASSETS_QTYPE_DIR / dest_name)
                sample_img_rel = f"./assets/question-types/{dest_name}"

        out.append(
            {
                "id": tid,
                "order": item.get("order", 0),
                "modality": item.get("modality"),
                "skill": item.get("skill"),
                "excel_name": item.get("excelName"),
                "display_name": item.get("displayName"),
                "grades": grades,
                "interaction_pattern": item.get("interactionPattern"),
                "ui_tag": item.get("uiTag"),
                "zhongkao_tier": audit["zhongkao_tier"],
                "blueprint_slot_id": audit["blueprint_slot_id"],
                "audit_status": audit["audit_status"],
                "audit_verdict": audit["audit_verdict"],
                "audit_notes": audit["audit_notes"],
                "recommended_action": audit["recommended_action"],
                "summary": item.get("summary"),
                "format_spec": item.get("formatSpec"),
                "sample_image": sample_img_rel,
                "rendered_sample": item.get("renderedSample"),
                "source_origin": "zhongkao_english_hub_taxonomy",
            }
        )

    out.extend(MISSING_PLACEHOLDERS)
    tier_order = {
        "gd_written_core": 1,
        "fs_listening_speaking_core": 2,
        "gd_paper_listening": 3,
        "extension_or_non_core": 4,
    }
    out.sort(key=lambda x: (tier_order.get(x["zhongkao_tier"], 9), x["order"], x["id"]))
    return out, total_source_types


def read_excel_rows() -> tuple[list[dict], list[dict]]:
    ns = {
        "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    with zipfile.ZipFile(SOURCE_XLSX) as z:
        sst: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("main:si", ns):
                sst.append(
                    "".join(
                        t.text or ""
                        for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    )
                )
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}

        def parse_sheet(target: str) -> list[dict]:
            if not target.startswith("xl/"):
                target = "xl/" + target.lstrip("/")
            root = ET.fromstring(z.read(target))
            rows = root.findall(".//main:sheetData/main:row", ns)
            parsed = []
            for r in rows:
                row_num = int(r.attrib.get("r", "0"))
                cells: dict[str, str] = {}
                for c in r.findall("main:c", ns):
                    col = "".join(ch for ch in c.attrib.get("r", "") if ch.isalpha())
                    t = c.attrib.get("t")
                    v = c.find("main:v", ns)
                    is_el = c.find("main:is", ns)
                    if t == "s" and v is not None:
                        val = sst[int(v.text)]
                    elif t == "inlineStr" and is_el is not None:
                        val = "".join(
                            x.text or ""
                            for x in is_el.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                        )
                    elif v is not None:
                        val = v.text or ""
                    else:
                        val = ""
                    cells[col] = val
                parsed.append({"_row": row_num, **cells})
            return parsed

        sheets = {}
        for s in wb.findall(".//main:sheet", ns):
            name = s.attrib["name"]
            rid = s.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            sheets[name] = parse_sheet(rel_map[rid])

    vocab_raw = sheets["单词总表"][1:]
    notes_raw = sheets["提取说明"][1:]
    return vocab_raw, notes_raw


def clean_phonetic(raw: str) -> tuple[str, bool]:
    s = raw.strip()
    if not s:
        return "", False
    # Fix Cambridge UK superscript-r space artifacts: e.g. "/ɪˈreɪ.zə r/" -> "/ɪˈreɪ.zə(r)/"
    fixed = re.sub(r"\s+r/", "(r)/", s)
    fixed = re.sub(r"\s+r\s+", "(r) ", fixed)
    # Collapse double spaces
    fixed = re.sub(r"\s{2,}", " ", fixed)
    return fixed, (fixed != s)


def make_word_id(lemma: str, used: set[str]) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", lemma.lower()).strip("_")
    if not slug:
        slug = "entry"
    cand = f"w_{slug}"
    if cand in used:
        h = hashlib.sha1(lemma.encode("utf-8")).hexdigest()[:6]
        cand = f"w_{slug}_{h}"
    used.add(cand)
    return cand


def clean_vocab(vocab_raw: list[dict]) -> tuple[list[dict], list[dict], dict]:
    # Pre-scan which (vol, word_lower) have non-empty valid units so we can detect empty-unit shadow duplicates
    vol_word_has_unit: dict[tuple[str, str], list[str]] = defaultdict(list)
    for r in vocab_raw:
        vol = r.get("A", "").strip()
        unit = r.get("B", "").strip()
        w_low = r.get("C", "").strip().lower()
        if vol in ("7-A", "7-B", "8-A") and unit and unit not in ("Unit 8", "Unit 9", "Unit 10", "Unit 13"):
            if unit not in vol_word_has_unit[(vol, w_low)]:
                vol_word_has_unit[(vol, w_low)].append(unit)

    grouped: dict[str, list[dict]] = defaultdict(list)
    for r in vocab_raw:
        word_raw = r.get("C", "").strip()
        lemma = word_raw.lower()
        grouped[lemma].append(r)

    canonical_list: list[dict] = []
    occurrences_list: list[dict] = []
    used_ids: set[str] = set()

    # Stats counters
    stats = Counter()

    for lemma in sorted(grouped.keys()):
        rows = grouped[lemma]
        word_id = make_word_id(lemma, used_ids)

        # Pick best display_word (prefer capitalized proper noun / acronym if consistent, else first)
        display_candidates = [r.get("C", "").strip() for r in rows]
        display_word = Counter(display_candidates).most_common(1)[0][0]
        # Prefer textbook casing if one is capitalized like T-shirt, Monday, English
        for c in display_candidates:
            if any(ch.isupper() for ch in c):
                display_word = c
                break

        pos_canonical_set: list[str] = []
        pos_raw_list: list[str] = []
        pos_normalized_any = False

        phonetics_clean: list[str] = []
        phonetics_raw: list[str] = []
        phonetic_sources: list[str] = []
        cambridge_url = ""
        phonetic_fixed_any = False

        meanings_zh: list[str] = []
        volumes: list[str] = []
        units_clean: list[str] = []
        unit_anomalies: list[dict] = []
        stages_raw: set[str] = set()
        source_files: set[str] = set()
        curriculum_orig_entries: list[str] = []

        # Track seen (vol, unit_clean) within this word to tag occurrence dedup_status
        seen_vol_unit: set[tuple[str, str]] = set()
        has_dup_merged = False

        for r in rows:
            row_num = r["_row"]
            vol = r.get("A", "").strip()
            unit_raw = r.get("B", "").strip()
            word_raw = r.get("C", "").strip()
            phon_raw = r.get("D", "").strip()
            pos_raw = r.get("E", "").strip()
            meaning = r.get("F", "").strip()
            page = r.get("G", "").strip()
            stage_raw = r.get("H", "").strip()
            orig_entry = r.get("I", "").strip()
            entry_src = r.get("J", "").strip()
            phon_src = r.get("K", "").strip()
            phon_url = r.get("L", "").strip()

            # 1. POS normalization
            mapped_pos = POS_MAP.get(pos_raw)
            if mapped_pos is None:
                mapped_pos = [pos_raw] if pos_raw else []
            if pos_raw and mapped_pos != [pos_raw]:
                pos_normalized_any = True
                stats["rows_pos_normalized"] += 1
            if pos_raw and pos_raw not in pos_raw_list:
                pos_raw_list.append(pos_raw)
            for p in mapped_pos:
                if p not in pos_canonical_set:
                    pos_canonical_set.append(p)

            # 2. Phonetic cleaning
            phon_clean, phon_fixed = clean_phonetic(phon_raw)
            if phon_fixed:
                phonetic_fixed_any = True
                stats["rows_phonetic_fixed"] += 1
            if phon_raw and phon_raw not in phonetics_raw:
                phonetics_raw.append(phon_raw)
            if phon_clean and phon_clean not in phonetics_clean:
                phonetics_clean.append(phon_clean)
            if phon_src and phon_src not in phonetic_sources:
                phonetic_sources.append(phon_src)
            if phon_url and not cambridge_url:
                cambridge_url = phon_url

            # 3. Meaning
            if meaning and meaning not in meanings_zh:
                meanings_zh.append(meaning)

            # 4. Volume & Unit anomaly check
            if vol and vol not in volumes:
                volumes.append(vol)

            unit_clean = unit_raw
            is_unit_anomaly = False
            if vol == "7-A" and unit_raw in ("Unit 8", "Unit 9", "Unit 10", "Unit 13"):
                is_unit_anomaly = True
                unit_clean = "Starter"
                unit_anomalies.append(
                    {
                        "row_num": row_num,
                        "volume": vol,
                        "unit_raw": unit_raw,
                        "unit_suggested": "Starter",
                        "page": page,
                        "reason": f"外研社2024七上仅含 Starter + Unit 1–6，OCR 误将页码 {page} 识别为 {unit_raw}",
                    }
                )
                stats["rows_ocr_unit_anomaly"] += 1

            if vol in ("7-A", "7-B", "8-A") and unit_clean:
                tag = f"{vol} {unit_clean}"
                if tag not in units_clean:
                    units_clean.append(tag)

            if stage_raw:
                stages_raw.add(stage_raw)
            if orig_entry and orig_entry not in curriculum_orig_entries:
                curriculum_orig_entries.append(orig_entry)
            if entry_src:
                for part in re.split(r"[；;]+", entry_src):
                    if part.strip():
                        source_files.add(part.strip())

            # 5. Occurrence dedup classification
            if vol == "义务教育主词表":
                dedup_status = "curriculum_master"
            elif not unit_raw and vol in ("7-A", "7-B", "8-A") and vol_word_has_unit.get((vol, lemma)):
                dedup_status = "empty_unit_shadow_dup"
                has_dup_merged = True
                stats["rows_empty_unit_shadow_dup"] += 1
            elif (vol, unit_clean) in seen_vol_unit:
                dedup_status = "same_unit_dup_merged"
                has_dup_merged = True
                stats["rows_same_unit_dup"] += 1
            else:
                dedup_status = "primary"
                seen_vol_unit.add((vol, unit_clean))

            occurrences_list.append(
                {
                    "occ_id": f"occ_{row_num:04d}",
                    "word_id": word_id,
                    "row_num": row_num,
                    "volume": vol,
                    "unit_raw": unit_raw,
                    "unit_cleaned": unit_clean,
                    "unit_anomaly": is_unit_anomaly,
                    "page": page,
                    "word_raw": word_raw,
                    "phonetic_raw": phon_raw,
                    "phonetic_cleaned": phon_clean,
                    "pos_raw": pos_raw,
                    "pos_canonical": mapped_pos,
                    "meaning_zh": meaning,
                    "stage_raw": stage_raw,
                    "curriculum_orig": orig_entry,
                    "entry_source": entry_src,
                    "phonetic_source": phon_src,
                    "dedup_status": dedup_status,
                }
            )

        # Determine canonical stage
        if "初中新增" in stages_raw:
            stage = "junior_new"
            stage_label = "初中新增"
        elif "小学基础" in stages_raw:
            stage = "primary_base"
            stage_label = "小学基础"
        else:
            stage = "textbook_untagged"
            stage_label = "教材实出·待补学段"

        # Determine textbook presence & missing unit flag
        textbook_vols = [v for v in volumes if v != "义务教育主词表"]
        has_curriculum = "义务教育主词表" in volumes
        missing_unit_only = bool(textbook_vols) and len(units_clean) == 0

        # Build QA flags
        qa_flags: list[str] = []
        if pos_normalized_any:
            qa_flags.append("pos_normalized")
        if phonetic_fixed_any:
            qa_flags.append("phonetic_space_fixed")
        if has_dup_merged:
            qa_flags.append("duplicate_merged")
        if not phonetics_clean:
            qa_flags.append("missing_phonetic")
        if stage == "textbook_untagged":
            qa_flags.append("missing_stage")
        if unit_anomalies:
            qa_flags.append("ocr_unit_anomaly")
        if missing_unit_only:
            qa_flags.append("missing_unit_in_textbook")

        needs_human = any(
            f in qa_flags for f in ("missing_phonetic", "missing_stage", "ocr_unit_anomaly", "missing_unit_in_textbook")
        )
        auto_fixed = any(f in qa_flags for f in ("pos_normalized", "phonetic_space_fixed", "duplicate_merged"))

        if needs_human:
            qa_status = "needs_review"
        elif auto_fixed:
            qa_status = "auto_fixed"
        else:
            qa_status = "clean"

        is_phrase = (" " in display_word) or ("phrase" in pos_canonical_set) or ("phrasal_v." in pos_canonical_set)

        canonical_list.append(
            {
                "word_id": word_id,
                "lemma": lemma,
                "display_word": display_word,
                "is_phrase": is_phrase,
                "word_count": len(display_word.split()),
                "pos_canonical": pos_canonical_set,
                "pos_raw_list": pos_raw_list,
                "phonetic_uk": phonetics_clean[0] if phonetics_clean else "",
                "phonetic_variants": phonetics_clean,
                "phonetic_raw_list": phonetics_raw,
                "phonetic_sources": phonetic_sources,
                "cambridge_url": cambridge_url,
                "meanings_zh": meanings_zh,
                "primary_meaning_zh": "；".join(meanings_zh),
                "stage": stage,
                "stage_label": stage_label,
                "in_junior_core": stage in ("junior_new", "textbook_untagged"),
                "in_compulsory_all": True,
                "volumes": volumes,
                "textbook_volumes": textbook_vols,
                "in_curriculum_master": has_curriculum,
                "units_clean": sorted(units_clean),
                "unit_anomalies": unit_anomalies,
                "curriculum_orig_entries": curriculum_orig_entries,
                "occurrence_count": len(rows),
                "qa_flags": qa_flags,
                "qa_status": qa_status,
                "custom_tags": [],
                "notes": "",
            }
        )

    return canonical_list, occurrences_list, dict(stats)


def build_qa_issues(qtypes: list[dict], vocab_canonical: list[dict], vocab_occ: list[dict], etl_stats: dict) -> dict:
    def ids_with_flag(flag: str) -> list[str]:
        return [w["word_id"] for w in vocab_canonical if flag in w["qa_flags"]]

    rules = [
        {
            "rule_id": "v_rule_pos_norm",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": "词性写法 36 种混杂 → 规范化枚举（16 类标准词性）",
            "description": "原始 Excel 混用 noun / 名词 / n.、adjective / 形容词 / adj.、verb / 动词 / v. 及复合词性，ETL 已统一映射至 pos_canonical，同时完整保留 pos_raw_list 溯源。",
            "affected_words": len(ids_with_flag("pos_normalized")),
            "affected_rows": etl_stats.get("rows_pos_normalized", 0),
            "sample_ids": ids_with_flag("pos_normalized")[:12],
            "filter_flag": "pos_normalized",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_dedup_merge",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": "重复词条归并（2,674 行 → 1,873 唯一主键）",
            "description": "原表仅做整行完全匹配去重，导致因词性简写/页码差异产生的同单元重复（如 without 同时有 preposition/p.16 与 prep./p.1）及空单元影子行（7-B 375词、8-A 90词）大量冗余。ETL 已归一化为 1 词 1 主键，所有原始行保留在 vocab_occurrences 明细表。",
            "affected_words": len(ids_with_flag("duplicate_merged")),
            "affected_rows": etl_stats.get("rows_same_unit_dup", 0) + etl_stats.get("rows_empty_unit_shadow_dup", 0),
            "sample_ids": ids_with_flag("duplicate_merged")[:12],
            "filter_flag": "duplicate_merged",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_phonetic_space",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": "音标尾部多余空格修复（/…ə r/ → /…ə(r)/）",
            "description": "Cambridge UK 词典提取时将上标 r 变成了空格+r（如 /ɪˈreɪ.zə r/）。ETL 已自动规范为标准英式音标 /ɪˈreɪ.zə(r)/，原值保留于 phonetic_raw_list。",
            "affected_words": len(ids_with_flag("phonetic_space_fixed")),
            "affected_rows": etl_stats.get("rows_phonetic_fixed", 0),
            "sample_ids": ids_with_flag("phonetic_space_fixed")[:12],
            "filter_flag": "phonetic_space_fixed",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_ocr_unit",
            "domain": "vocab",
            "severity": "needs_review",
            "title": "7-A 单元号 OCR 异常（Unit 8 / 9 / 10 / 13 实为 Starter 页码）",
            "description": "外研社 2024 七上仅有 Starter + Unit 1–6，原表中 13 条记录的页码（8/9/10/13）被 OCR 误填为 Unit 8/9/10/13。ETL 已建议归正为 Starter，请核验确认。",
            "affected_words": len(ids_with_flag("ocr_unit_anomaly")),
            "affected_rows": etl_stats.get("rows_ocr_unit_anomaly", 0),
            "sample_ids": ids_with_flag("ocr_unit_anomaly"),
            "filter_flag": "ocr_unit_anomaly",
            "batch_action": "confirm_starter_fix",
        },
        {
            "rule_id": "v_rule_missing_stage",
            "domain": "vocab",
            "severity": "needs_review",
            "title": "教材实出词条缺少学段标签（多为教材短语/拓展词）",
            "description": "共 234 个独立词/短语（如 junior high, point out, take part in, textbook）出现在 7-A/7-B/8-A 教材中，但未命中义务教育主词表，故原表“学段”列为空。建议在工作台统一确认归类为「教材核心拓展词」或「初中新增」。",
            "affected_words": len(ids_with_flag("missing_stage")),
            "affected_rows": len([o for o in vocab_occ if not o["stage_raw"]]),
            "sample_ids": ids_with_flag("missing_stage")[:12],
            "filter_flag": "missing_stage",
            "batch_action": "tag_untagged_as_junior",
        },
        {
            "rule_id": "v_rule_missing_phonetic",
            "domain": "vocab",
            "severity": "needs_review",
            "title": "缺少音标（多为短语或未核对词条）",
            "description": "共 96 个唯一词条（101 原始行）缺少音标，大多数为多词短语（如 junior high, take part in），少量单词待补齐 UK IPA。",
            "affected_words": len(ids_with_flag("missing_phonetic")),
            "affected_rows": len([o for o in vocab_occ if not o["phonetic_raw"]]),
            "sample_ids": ids_with_flag("missing_phonetic")[:12],
            "filter_flag": "missing_phonetic",
            "batch_action": "filter_in_vocab",
        },
        {
            "rule_id": "v_rule_missing_unit",
            "domain": "vocab",
            "severity": "needs_review",
            "title": "教材词条完全缺失单元归属",
            "description": "少数 7-A / 7-B 教材词条在原表所有出现行中均无单元号（如 7-A Starter 部分单词），建议后续对照外研社教材目录补全。",
            "affected_words": len(ids_with_flag("missing_unit_in_textbook")),
            "affected_rows": len([o for o in vocab_occ if o["volume"] in ("7-A", "7-B", "8-A") and not o["unit_raw"]]),
            "sample_ids": ids_with_flag("missing_unit_in_textbook")[:12],
            "filter_flag": "missing_unit_in_textbook",
            "batch_action": "filter_in_vocab",
        },
        {
            "rule_id": "q_rule_missing_core",
            "domain": "question_types",
            "severity": "critical",
            "title": "广东/佛山中考 120 分结构存在 4 个题型库缺口",
            "description": "原公立 1–9 题型库缺少「读写综合·A.回答问题（10分）」以及「佛山人机对话听说 3 大题（30分）」。已在数据库补建标准占位 ID，待补录样题。",
            "affected_words": len([q for q in qtypes if q["audit_status"] == "missing_sample"]),
            "affected_rows": len([q for q in qtypes if q["audit_status"] == "missing_sample"]),
            "sample_ids": [q["id"] for q in qtypes if q["audit_status"] == "missing_sample"],
            "filter_flag": "missing_sample",
            "batch_action": "jump_qtypes",
        },
        {
            "rule_id": "q_rule_mismatch",
            "domain": "question_types",
            "severity": "needs_review",
            "title": "3 个原标注 7–9 年级题型存在中考口径冲突或标题错配",
            "description": "① 单项选择（广东 2020 已取消）；② 阅读选择三选一（小升初过渡题型）；③ 听对话选图片（纸笔听力且样题标题误写为“A. 听单句话”）。",
            "affected_words": len([q for q in qtypes if q["audit_status"] == "mismatch"]),
            "affected_rows": len([q for q in qtypes if q["audit_status"] == "mismatch"]),
            "sample_ids": [q["id"] for q in qtypes if q["audit_status"] == "mismatch"],
            "filter_flag": "mismatch",
            "batch_action": "jump_qtypes",
        },
    ]
    return {"generated_at": datetime.now(timezone.utc).isoformat(), "rules": rules}


def build_sqlite(
    blueprint: dict,
    qtypes: list[dict],
    vocab_canonical: list[dict],
    vocab_occ: list[dict],
    qa_issues: dict,
) -> None:
    db_path = DB_DIR / "zhongkao_resources.sqlite"
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    cur.executescript(
        """
        PRAGMA foreign_keys = ON;

        CREATE TABLE exam_blueprint_slots (
            slot_id TEXT PRIMARY KEY,
            part_id TEXT NOT NULL,
            part_title TEXT NOT NULL,
            section_no TEXT NOT NULL,
            name TEXT NOT NULL,
            score REAL NOT NULL,
            item_count INTEGER NOT NULL,
            coverage_status TEXT NOT NULL,
            core_skills_json TEXT NOT NULL
        );

        CREATE TABLE question_types (
            id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            excel_name TEXT,
            modality TEXT NOT NULL,
            skill TEXT NOT NULL,
            grades_json TEXT NOT NULL,
            interaction_pattern TEXT,
            ui_tag TEXT,
            zhongkao_tier TEXT NOT NULL,
            blueprint_slot_id TEXT,
            audit_status TEXT NOT NULL,
            audit_verdict TEXT NOT NULL,
            audit_notes TEXT NOT NULL,
            recommended_action TEXT,
            summary TEXT,
            format_spec_json TEXT,
            sample_image TEXT,
            rendered_sample_json TEXT,
            source_origin TEXT NOT NULL,
            FOREIGN KEY (blueprint_slot_id) REFERENCES exam_blueprint_slots(slot_id)
        );

        CREATE TABLE vocab_canonical (
            word_id TEXT PRIMARY KEY,
            lemma TEXT NOT NULL UNIQUE,
            display_word TEXT NOT NULL,
            is_phrase INTEGER NOT NULL,
            word_count INTEGER NOT NULL,
            pos_canonical_json TEXT NOT NULL,
            pos_raw_json TEXT NOT NULL,
            phonetic_uk TEXT,
            phonetic_raw_json TEXT NOT NULL,
            cambridge_url TEXT,
            primary_meaning_zh TEXT NOT NULL,
            meanings_zh_json TEXT NOT NULL,
            stage TEXT NOT NULL,
            stage_label TEXT NOT NULL,
            in_junior_core INTEGER NOT NULL,
            volumes_json TEXT NOT NULL,
            units_clean_json TEXT NOT NULL,
            occurrence_count INTEGER NOT NULL,
            qa_flags_json TEXT NOT NULL,
            qa_status TEXT NOT NULL,
            custom_tags_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE vocab_occurrences (
            occ_id TEXT PRIMARY KEY,
            word_id TEXT NOT NULL,
            row_num INTEGER NOT NULL,
            volume TEXT NOT NULL,
            unit_raw TEXT,
            unit_cleaned TEXT,
            unit_anomaly INTEGER NOT NULL,
            page TEXT,
            word_raw TEXT NOT NULL,
            phonetic_raw TEXT,
            phonetic_cleaned TEXT,
            pos_raw TEXT,
            pos_canonical_json TEXT NOT NULL,
            meaning_zh TEXT,
            stage_raw TEXT,
            entry_source TEXT,
            phonetic_source TEXT,
            dedup_status TEXT NOT NULL,
            FOREIGN KEY (word_id) REFERENCES vocab_canonical(word_id)
        );

        CREATE TABLE qa_rules (
            rule_id TEXT PRIMARY KEY,
            domain TEXT NOT NULL,
            severity TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            affected_words INTEGER NOT NULL,
            affected_rows INTEGER NOT NULL,
            sample_ids_json TEXT NOT NULL
        );

        -- Future Extension Tables (Phase 2: Real Zhongkao Past Papers & Word-Item Analytics)
        CREATE TABLE exam_papers (
            paper_id TEXT PRIMARY KEY,
            year INTEGER NOT NULL,
            region TEXT NOT NULL,
            exam_type TEXT NOT NULL,
            title TEXT NOT NULL,
            total_score REAL NOT NULL,
            source_ref TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE exam_items (
            item_id TEXT PRIMARY KEY,
            paper_id TEXT NOT NULL,
            question_type_id TEXT NOT NULL,
            blueprint_slot_id TEXT,
            section_order INTEGER NOT NULL,
            stem_text TEXT,
            passage_text TEXT,
            answer_key_json TEXT,
            knowledge_points_json TEXT,
            FOREIGN KEY (paper_id) REFERENCES exam_papers(paper_id),
            FOREIGN KEY (question_type_id) REFERENCES question_types(id),
            FOREIGN KEY (blueprint_slot_id) REFERENCES exam_blueprint_slots(slot_id)
        );

        CREATE TABLE item_vocab_links (
            item_id TEXT NOT NULL,
            word_id TEXT NOT NULL,
            role TEXT NOT NULL, -- 'tested_blank' | 'option_distractor' | 'passage_core'
            frequency INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY (item_id, word_id, role),
            FOREIGN KEY (item_id) REFERENCES exam_items(item_id),
            FOREIGN KEY (word_id) REFERENCES vocab_canonical(word_id)
        );

        CREATE INDEX idx_vocab_stage ON vocab_canonical(stage);
        CREATE INDEX idx_vocab_qa_status ON vocab_canonical(qa_status);
        CREATE INDEX idx_occ_word_id ON vocab_occurrences(word_id);
        CREATE INDEX idx_occ_volume ON vocab_occurrences(volume);
        CREATE INDEX idx_qtypes_tier ON question_types(zhongkao_tier);
        """
    )

    for part in blueprint["parts"]:
        for slot in part["slots"]:
            cur.execute(
                "INSERT INTO exam_blueprint_slots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    slot["slot_id"],
                    part["part_id"],
                    part["title"],
                    slot["section_no"],
                    slot["name"],
                    slot["score"],
                    slot["item_count"],
                    slot["coverage_status"],
                    json.dumps(slot["core_skills"], ensure_ascii=False),
                ),
            )

    for q in qtypes:
        cur.execute(
            "INSERT INTO question_types VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                q["id"],
                q["display_name"],
                q["excel_name"],
                q["modality"],
                q["skill"],
                json.dumps(q["grades"], ensure_ascii=False),
                q["interaction_pattern"],
                q["ui_tag"],
                q["zhongkao_tier"],
                q["blueprint_slot_id"],
                q["audit_status"],
                q["audit_verdict"],
                q["audit_notes"],
                q["recommended_action"],
                q["summary"],
                json.dumps(q["format_spec"], ensure_ascii=False) if q["format_spec"] else None,
                q["sample_image"],
                json.dumps(q["rendered_sample"], ensure_ascii=False) if q["rendered_sample"] else None,
                q["source_origin"],
            ),
        )

    for w in vocab_canonical:
        cur.execute(
            "INSERT INTO vocab_canonical VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                w["word_id"],
                w["lemma"],
                w["display_word"],
                1 if w["is_phrase"] else 0,
                w["word_count"],
                json.dumps(w["pos_canonical"], ensure_ascii=False),
                json.dumps(w["pos_raw_list"], ensure_ascii=False),
                w["phonetic_uk"],
                json.dumps(w["phonetic_raw_list"], ensure_ascii=False),
                w["cambridge_url"],
                w["primary_meaning_zh"],
                json.dumps(w["meanings_zh"], ensure_ascii=False),
                w["stage"],
                w["stage_label"],
                1 if w["in_junior_core"] else 0,
                json.dumps(w["volumes"], ensure_ascii=False),
                json.dumps(w["units_clean"], ensure_ascii=False),
                w["occurrence_count"],
                json.dumps(w["qa_flags"], ensure_ascii=False),
                w["qa_status"],
                "[]",
                "",
            ),
        )

    for o in vocab_occ:
        cur.execute(
            "INSERT INTO vocab_occurrences VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                o["occ_id"],
                o["word_id"],
                o["row_num"],
                o["volume"],
                o["unit_raw"],
                o["unit_cleaned"],
                1 if o["unit_anomaly"] else 0,
                o["page"],
                o["word_raw"],
                o["phonetic_raw"],
                o["phonetic_cleaned"],
                o["pos_raw"],
                json.dumps(o["pos_canonical"], ensure_ascii=False),
                o["meaning_zh"],
                o["stage_raw"],
                o["entry_source"],
                o["phonetic_source"],
                o["dedup_status"],
            ),
        )

    for r in qa_issues["rules"]:
        cur.execute(
            "INSERT INTO qa_rules VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                r["rule_id"],
                r["domain"],
                r["severity"],
                r["title"],
                r["description"],
                r["affected_words"],
                r["affected_rows"],
                json.dumps(r["sample_ids"], ensure_ascii=False),
            ),
        )

    conn.commit()
    conn.close()


def write_schemas() -> None:
    vocab_schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://yimwang1-bit.github.io/zhongkao-english-datahub/schema/vocab-canonical.schema.json",
        "title": "Zhongkao Canonical Vocabulary Entry",
        "description": "1 word = 1 canonical primary key (word_id), workflow & AI-engine ready.",
        "type": "object",
        "required": [
            "word_id",
            "lemma",
            "display_word",
            "pos_canonical",
            "primary_meaning_zh",
            "stage",
            "qa_status",
        ],
        "properties": {
            "word_id": {"type": "string", "pattern": "^w_[a-z0-9_]+$"},
            "lemma": {"type": "string"},
            "display_word": {"type": "string"},
            "is_phrase": {"type": "boolean"},
            "word_count": {"type": "integer", "minimum": 1},
            "pos_canonical": {
                "type": "array",
                "items": {
                    "type": "string",
                    "enum": [
                        "n.", "v.", "adj.", "adv.", "prep.", "conj.", "pron.",
                        "det.", "art.", "num.", "int.", "modal", "title",
                        "phrase", "phrasal_v.", "prep_phrase"
                    ],
                },
            },
            "phonetic_uk": {"type": "string"},
            "meanings_zh": {"type": "array", "items": {"type": "string"}},
            "primary_meaning_zh": {"type": "string"},
            "stage": {"type": "string", "enum": ["junior_new", "textbook_untagged", "primary_base"]},
            "in_junior_core": {"type": "boolean"},
            "volumes": {"type": "array", "items": {"type": "string"}},
            "units_clean": {"type": "array", "items": {"type": "string"}},
            "qa_flags": {"type": "array", "items": {"type": "string"}},
            "qa_status": {"type": "string", "enum": ["clean", "auto_fixed", "needs_review", "verified", "excluded"]},
            "custom_tags": {"type": "array", "items": {"type": "string"}},
            "notes": {"type": "string"},
        },
    }

    qtype_schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://yimwang1-bit.github.io/zhongkao-english-datahub/schema/question-type.schema.json",
        "title": "Zhongkao Audited Question Type",
        "type": "object",
        "required": ["id", "display_name", "modality", "skill", "zhongkao_tier", "audit_status"],
        "properties": {
            "id": {"type": "string"},
            "display_name": {"type": "string"},
            "modality": {"type": "string", "enum": ["written", "listening", "listening_speaking"]},
            "skill": {"type": "string"},
            "zhongkao_tier": {
                "type": "string",
                "enum": [
                    "gd_written_core",
                    "fs_listening_speaking_core",
                    "gd_paper_listening",
                    "extension_or_non_core",
                ],
            },
            "blueprint_slot_id": {"type": ["string", "null"]},
            "audit_status": {"type": "string", "enum": ["verified", "needs_review", "mismatch", "missing_sample"]},
            "audit_verdict": {"type": "string"},
            "audit_notes": {"type": "string"},
            "format_spec": {"type": ["object", "null"]},
            "rendered_sample": {"type": ["object", "null"]},
        },
    }

    exam_paper_schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "https://yimwang1-bit.github.io/zhongkao-english-datahub/schema/exam-paper.schema.json",
        "title": "Phase-2 Extension Contract: Real Zhongkao Past Paper",
        "description": "Reserved foreign-key schema so future real Zhongkao past papers plug directly into vocab_canonical and question_types.",
        "type": "object",
        "required": ["paper_id", "year", "region", "title", "items"],
        "properties": {
            "paper_id": {"type": "string", "examples": ["gd_2024_written", "fs_2024_ls"]},
            "year": {"type": "integer", "minimum": 2018, "maximum": 2035},
            "region": {"type": "string", "examples": ["广东省统考", "佛山顺德"]},
            "exam_type": {"type": "string", "enum": ["written_90", "listening_speaking_30", "full_120"]},
            "title": {"type": "string"},
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": ["item_id", "question_type_id", "blueprint_slot_id"],
                    "properties": {
                        "item_id": {"type": "string"},
                        "question_type_id": {"type": "string", "description": "FK -> question_types.id"},
                        "blueprint_slot_id": {"type": "string", "description": "FK -> exam_blueprint.slots[].slot_id"},
                        "passage_text": {"type": "string"},
                        "linked_word_ids": {
                            "type": "array",
                            "items": {"type": "string", "description": "FK -> vocab_canonical.word_id"},
                        },
                    },
                },
            },
        },
    }

    (SCHEMA_DIR / "vocab-canonical.schema.json").write_text(
        json.dumps(vocab_schema, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (SCHEMA_DIR / "question-type.schema.json").write_text(
        json.dumps(qtype_schema, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (SCHEMA_DIR / "exam-paper.schema.json").write_text(
        json.dumps(exam_paper_schema, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def main() -> None:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    SCHEMA_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_QTYPE_DIR.mkdir(parents=True, exist_ok=True)

    blueprint = build_exam_blueprint()
    qtypes, total_source_qtypes = build_question_types()
    vocab_raw, notes_raw = read_excel_rows()
    vocab_canonical, vocab_occ, etl_stats = clean_vocab(vocab_raw)
    qa_issues = build_qa_issues(qtypes, vocab_canonical, vocab_occ, etl_stats)

    stage_counts = Counter(w["stage"] for w in vocab_canonical)
    qa_counts = Counter(w["qa_status"] for w in vocab_canonical)
    tier_counts = Counter(q["zhongkao_tier"] for q in qtypes)
    q_audit_counts = Counter(q["audit_status"] for q in qtypes)
    pos_counts = Counter(p for w in vocab_canonical for p in w["pos_canonical"])

    meta = {
        "project": "中考英语基础资源数据库 (zhongkao-english-datahub)",
        "version": "1.0.0",
        "built_at": datetime.now(timezone.utc).isoformat(),
        "sources": {
            "question_types": {
                "origin": "yimwang1-bit/zhongkao-english-hub/data/taxonomy/question-types.json",
                "raw_total": total_source_qtypes,
                "filtered_grade_7_9": 12,
                "gap_placeholders_added": len(MISSING_PLACEHOLDERS),
                "final_total": len(qtypes),
            },
            "vocabulary": {
                "origin": "FLTRP-2024-及义务教育主词表.xlsx",
                "raw_rows": len(vocab_raw),
                "canonical_words": len(vocab_canonical),
                "dedup_reduction_rows": len(vocab_raw) - len(vocab_canonical),
                "extraction_notes": [
                    {"item": r.get("A", ""), "detail": r.get("B", "")} for r in notes_raw if r.get("A")
                ],
            },
        },
        "summary": {
            "vocab_by_stage": dict(stage_counts),
            "vocab_by_qa_status": dict(qa_counts),
            "vocab_junior_core_total": stage_counts["junior_new"] + stage_counts["textbook_untagged"],
            "vocab_pos_distribution": dict(pos_counts.most_common()),
            "qtypes_by_tier": dict(tier_counts),
            "qtypes_by_audit_status": dict(q_audit_counts),
            "etl_fixes": etl_stats,
        },
    }

    (DB_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "exam_blueprint.json").write_text(json.dumps(blueprint, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "question_types.json").write_text(json.dumps(qtypes, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "vocab_canonical.json").write_text(
        json.dumps(vocab_canonical, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DB_DIR / "vocab_occurrences.json").write_text(
        json.dumps(vocab_occ, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DB_DIR / "qa_issues.json").write_text(json.dumps(qa_issues, ensure_ascii=False, indent=2), encoding="utf-8")

    build_sqlite(blueprint, qtypes, vocab_canonical, vocab_occ, qa_issues)
    write_schemas()

    print("ETL build complete!")
    print(json.dumps(meta["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
