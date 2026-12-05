#!/usr/bin/env python3
"""
Deterministic ETL Pipeline for 中考英语基础资源数据库 (zhongkao-english-datahub).

Verified Exam Standard (2024–2026 Latest Official Specification):
  - Part I  佛山市中考英语听说考试（人机对话，30分）:
      1. 模仿朗读（6分）
      2. 信息获取（15分：第一节听选信息 6×1.5=9分 + 第二节回答问题 4×1.5=6分）
      3. 信息转述及询问（9分：第一节信息转述 6分 + 第二节询问信息 2×1.5=3分）
  - Part II 广东省中考英语统一笔试（90分）:
      4. 一、语法选择（10×1=10分，语篇三选一）
      5. 二、完形填空（10×1=10分，语篇四选一）
      6. 三、阅读理解 A/B 篇（10×2=20分，应用文图表 + 说明/记叙四选一）
      7. 三、阅读理解 C 篇 · 配对阅读（5×2=10分，左栏5项配右栏7项）
      8. 四、短文填空（10×1.5=15分，12选10选词并用正确形式填空）
      9. 五、读写综合 · A. 回答问题（5×2=10分）
     10. 五、读写综合 · B. 书面表达（15分，思维导图/要点提示约80词）
  Total = 30 + 90 = 120 分（完整一套中考，10 个标准题型）
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import shutil
import sqlite3
import sys
import copy
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grammar_part1 import GRAMMAR_PART1
from grammar_part2 import GRAMMAR_PART2
from unit_fltrp_8a_u1 import UNIT_FLTRP_8A_U1
from exam_fltrp_8a_u1_a import EXAM_FLTRP_8A_U1_A

DECODED_UNITS: list[dict] = [UNIT_FLTRP_8A_U1]
MOCK_EXAMS: list[dict] = [EXAM_FLTRP_8A_U1_A]

REPO_ROOT = Path("/home/antigravity/yimwang1-bit/zhongkao-english-datahub")
SOURCE_HUB = Path("/home/antigravity/yimwang1-bit/zhongkao-english-hub")
SOURCE_QTYPES = SOURCE_HUB / "data/taxonomy/question-types.json"
SOURCE_XLSX = Path("/home/antigravity/upload/FLTRP-2024-及义务教育主词表.xlsx")
SOURCE_BOOK_REGISTRY = REPO_ROOT / "data/books/registry.json"
SOURCE_GRAMMAR_CSV = REPO_ROOT / "data/grammar/source_zhongkao_grammar.csv"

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


def build_exam_blueprint() -> dict:
    return {
        "schema_version": "2.0.0",
        "exam_name": "2025–2026 佛山 / 广东中考英语 120 分完整一套卷",
        "verified_against": "《佛山市初中学业水平英语听说考试说明》 + 2024–2025 广东省中考英语统考真题",
        "total_score": 120,
        "parts": [
            {
                "part_id": "part_1_fs_ls",
                "title": "Part I · 佛山英语听说考试（人机对话）",
                "short_label": "听说 30分",
                "score": 30,
                "weight_pct": 25.0,
                "exam_window": "每年约 4 月底（人机对话独立开考）",
                "note": "官方分值已核准：模仿朗读 6 分 + 信息获取 15 分（9+6）+ 信息转述及询问 9 分（6+3）= 30 分。",
                "slots": [
                    {
                        "slot_id": "zk_01_imitation",
                        "section_no": "听说一",
                        "name": "模仿朗读",
                        "score": 6,
                        "item_count": 1,
                        "question_type_ids": ["zk_ls_imitation"],
                        "coverage_status": "ready_template",
                        "core_skills": ["语音语调", "连读弱读", "意群停顿"],
                    },
                    {
                        "slot_id": "zk_02_info_get",
                        "section_no": "听说二",
                        "name": "信息获取（听选信息 9分 + 回答问题 6分）",
                        "score": 15,
                        "item_count": 10,
                        "question_type_ids": ["zk_ls_info_get"],
                        "coverage_status": "ready_template",
                        "core_skills": ["听选6×1.5分", "口头回答4×1.5分", "5W1H精准抓取"],
                    },
                    {
                        "slot_id": "zk_03_retell_ask",
                        "section_no": "听说三",
                        "name": "信息转述及询问（转述 6分 + 询问 3分）",
                        "score": 9,
                        "item_count": 3,
                        "question_type_ids": ["zk_ls_retell_ask"],
                        "coverage_status": "ready_template",
                        "core_skills": ["思维导图转述6分", "口头提2问3分", "第三人称与时态一致"],
                    },
                ],
            },
            {
                "part_id": "part_2_gd_written",
                "title": "Part II · 广东省中考统一笔试",
                "short_label": "笔试 90分",
                "score": 90,
                "weight_pct": 75.0,
                "exam_window": "每年 6 月全省统一笔试（90 分钟）",
                "note": "2023–2025 广东省统考笔试结构稳定：语法选择 10 + 完形 10 + 阅读 30（A/B四选一 20 + C配对阅读 10）+ 短文填空 12选10 15 + 读写综合 25（回答问题 10 + 书面表达 15）= 90 分。",
                "slots": [
                    {
                        "slot_id": "zk_04_grammar_cloze",
                        "section_no": "笔试一",
                        "name": "语法选择（语篇三选一）",
                        "score": 10,
                        "item_count": 10,
                        "question_type_ids": ["w_read_grammar_cloze"],
                        "coverage_status": "ready",
                        "core_skills": ["冠词/介词/代词", "时态语态", "非谓语与从句"],
                    },
                    {
                        "slot_id": "zk_05_semantic_cloze",
                        "section_no": "笔试二",
                        "name": "完形填空（语篇四选一）",
                        "score": 10,
                        "item_count": 10,
                        "question_type_ids": ["w_read_semantic_cloze"],
                        "coverage_status": "ready",
                        "core_skills": ["上下文复现", "词义辨析", "叙事逻辑"],
                    },
                    {
                        "slot_id": "zk_06_reading_ab",
                        "section_no": "笔试三 A/B",
                        "name": "阅读理解 A/B 篇（四选一）",
                        "score": 20,
                        "item_count": 10,
                        "question_type_ids": ["w_read_comprehension"],
                        "coverage_status": "ready",
                        "core_skills": ["应用文图表检索", "词义猜测", "推理与主旨结构"],
                    },
                    {
                        "slot_id": "zk_07_reading_c_match",
                        "section_no": "笔试三 C",
                        "name": "阅读理解 C 篇 · 配对阅读（左5配右7）",
                        "score": 10,
                        "item_count": 5,
                        "question_type_ids": ["w_read_info_matching"],
                        "coverage_status": "ready_template",
                        "core_skills": ["需求关键词定位", "同义替换匹配", "排除2个干扰项"],
                    },
                    {
                        "slot_id": "zk_08_word_cloze",
                        "section_no": "笔试四",
                        "name": "短文填空（12选10选词变形）",
                        "score": 15,
                        "item_count": 10,
                        "question_type_ids": ["w_read_word_cloze_12to10"],
                        "coverage_status": "ready",
                        "core_skills": ["先判词性", "词形变化", "2词多余排除"],
                    },
                    {
                        "slot_id": "zk_09_answer_questions",
                        "section_no": "笔试五 A",
                        "name": "读写综合 · A. 回答问题",
                        "score": 10,
                        "item_count": 5,
                        "question_type_ids": ["w_read_answer_questions"],
                        "coverage_status": "ready_template",
                        "core_skills": ["精准定位细节", "介词/时态/人称规范", "简答完整性"],
                    },
                    {
                        "slot_id": "zk_10_essay",
                        "section_no": "笔试五 B",
                        "name": "读写综合 · B. 书面表达",
                        "score": 15,
                        "item_count": 1,
                        "question_type_ids": ["w_write_mindmap_essay"],
                        "coverage_status": "ready",
                        "core_skills": ["思维导图要点全覆盖", "约80词三段式", "零语法红线"],
                    },
                ],
            },
        ],
    }


def build_question_types() -> tuple[list[dict], int]:
    raw = json.loads(SOURCE_QTYPES.read_text(encoding="utf-8"))
    total_source_types = len(raw["types"])
    src_by_id = {t["id"]: t for t in raw["types"]}

    # Clean assets/question-types so only retained Zhongkao images remain
    if ASSETS_QTYPE_DIR.exists():
        for f in ASSETS_QTYPE_DIR.glob("*.webp"):
            f.unlink()
    ASSETS_QTYPE_DIR.mkdir(parents=True, exist_ok=True)

    def copy_img(src_id: str) -> str | None:
        item = src_by_id.get(src_id)
        if not item or not item.get("sampleImage"):
            return None
        p = SOURCE_HUB / item["sampleImage"].lstrip("./")
        if not p.exists():
            return None
        shutil.copy2(p, ASSETS_QTYPE_DIR / p.name)
        return f"./assets/question-types/{p.name}"

    # Single canonical 10-item latest Zhongkao exam set (30pt Foshan LS + 90pt Guangdong Written = 120pt)
    canonical_10: list[dict] = [
        {
            "id": "zk_ls_imitation",
            "order": 1,
            "exam_part": "listening_speaking",
            "part_label": "佛山听说 · 30分",
            "section_no": "听说一",
            "score": 6,
            "modality": "listening_speaking",
            "skill": "speaking",
            "excel_name": None,
            "display_name": "模仿朗读",
            "short_name": "模仿朗读",
            "grades": [9],
            "interaction_pattern": "read_aloud",
            "ui_tag": "人机对话朗读",
            "zhongkao_tier": "fs_listening_speaking_core",
            "blueprint_slot_id": "zk_01_imitation",
            "audit_status": "verified",
            "audit_verdict": "已按佛山官方最新考纲核准（6分）",
            "audit_notes": "依据《佛山市初中学业水平英语听说考试说明》（2024起实施，沿用至今）：第一大题模仿朗读占 6 分。先听录音并默读约 50 秒，随后在 50 秒内完成约 90 词短文朗读。",
            "recommended_action": "后续可挂接真实机考录音音频与打分脚本。",
            "summary": "听一段约 90 词的英语短文示范朗读，随后模仿语音语调、连读弱读与意群停顿完整朗读。",
            "format_spec": {
                "itemCount": "1 篇短文 = 6 分",
                "response": "人机对话口语录音（约 50 秒）",
                "examRole": "佛山中考听说第一大题",
            },
            "sample_image": None,
            "source_origin": "verified_official_spec_template",
            "rendered_sample": {
                "template": "ls_imitation",
                "superHeading": "Part I · 佛山市中考英语听说考试（满分 30 分）",
                "heading": "一、模仿朗读（共 6 分）",
                "audioMeta": "听示范 1 遍 · 准备 50 秒 · 朗读 50 秒",
                "instruction": "听以下短文一遍，给你 50 秒的时间准备，然后模仿朗读。当听到“开始录音”的信号后，立即在 50 秒内朗读短文，当听到要求“停止录音”的信号时，应立即中止朗读。",
                "pointToggleLabel": "显示意群断句与语音考点",
                "passage": (
                    "Lingnan culture is an important part of traditional Chinese culture. "
                    "In Foshan, people are very proud of lion dance and Cantonese opera. "
                    "Every Spring Festival, colourful lions jump to the lively beat of drums / "
                    "to bring good luck to every family. Today, more and more young students "
                    "learn these traditional skills at school. They believe that keeping culture alive "
                    "helps them understand their hometown better and share its beauty with the world."
                ),
                "rubricPoints": [
                    {"tag": "准确度（3分）", "detail": "元音饱满，特别注意 -s / -ed 尾音清晰（lions, drums, helps）及重音准确（traditional, colourful）。"},
                    {"tag": "流畅度（2分）", "detail": "按意群自然停顿，不回读、不卡顿，避免逐词蹦读。"},
                    {"tag": "语调与情感（1分）", "detail": "并列列举升调、陈述句尾降调，自然体现说话者自豪语气。"},
                ],
            },
        },
        {
            "id": "zk_ls_info_get",
            "order": 2,
            "exam_part": "listening_speaking",
            "part_label": "佛山听说 · 30分",
            "section_no": "听说二",
            "score": 15,
            "modality": "listening_speaking",
            "skill": "listening_speaking",
            "excel_name": None,
            "display_name": "信息获取（听选 + 回答）",
            "short_name": "信息获取",
            "grades": [9],
            "interaction_pattern": "listen_speak_qa",
            "ui_tag": "听选 9分 + 回答 6分",
            "zhongkao_tier": "fs_listening_speaking_core",
            "blueprint_slot_id": "zk_02_info_get",
            "audit_status": "verified",
            "audit_verdict": "已纠偏并按官方最新分值核准（15分）",
            "audit_notes": "重要核准：原旧总控台误写为 12 分，按佛山官方考试说明实际为 15 分——第一节听选信息（3段对话共 6 问 × 1.5 分 = 9 分）+ 第二节回答问题（1段独白/对话 4 问 × 1.5 分 = 6 分）。",
            "recommended_action": "已按 9+6=15 分标准建模，可直接承接听说真题音频。",
            "summary": "分两节考查：第一节听 3 段对话后从 3 个选项中口头选答 6 问；第二节听短文后直接口头回答 4 个问题。",
            "format_spec": {
                "itemCount": "听选 6×1.5=9分 + 回答 4×1.5=6分 = 15 分",
                "response": "人机对话口头作答（每题 8–10 秒）",
                "examRole": "佛山中考听说第二大题",
            },
            "sample_image": None,
            "source_origin": "verified_official_spec_template",
            "rendered_sample": {
                "template": "ls_info_get",
                "superHeading": "Part I · 佛山市中考英语听说考试（满分 30 分）",
                "heading": "二、信息获取（共 15 分）",
                "audioMeta": "每段录音播放 2 遍 · 口头作答",
                "instruction": "本大题分两节：第一节听选信息（共 6 小题，每小题 1.5 分，共 9 分）；第二节回答问题（共 4 小题，每小题 1.5 分，共 6 分）。",
                "pointToggleLabel": "显示 5W1H 答题与评分要点",
                "partA": {
                    "title": "第一节 听选信息（1.5 分 × 6 = 9 分 · 示例展示第一段对话 2 问）",
                    "lead": "听第一段对话，回答第 1–2 两个问题。现在你有 10 秒钟的阅题时间。",
                    "questions": [
                        {
                            "num": 1,
                            "stem": "When will the school science fair start?",
                            "options": ["This Friday afternoon", "This Saturday morning", "Next Monday morning"],
                            "point": "时间细节抓取 · 完整读出所选短语，注意 Friday/Saturday 区分",
                        },
                        {
                            "num": 2,
                            "stem": "What project is Lucy going to show at the fair?",
                            "options": ["A solar car", "A water-saving robot", "A smart plant pot"],
                            "point": "核心名词短语 · 语音清晰、不漏冠词可得满分 1.5 分",
                        },
                    ],
                },
                "partB": {
                    "title": "第二节 回答问题（1.5 分 × 4 = 6 分 · 听短文口头作答）",
                    "lead": "听下面一段短文，录音播放两遍。请根据所听内容回答第 7–10 四个问题。",
                    "questions": [
                        {"num": 7, "stem": "Where did Tom go for his community volunteer work?", "point": "地点疑问词 Where → 必带介词（In/At the city library.）"},
                        {"num": 8, "stem": "How long did he spend helping the kids read?", "point": "时长疑问词 How long → For two hours."},
                        {"num": 9, "stem": "Who taught the kids how to make bookmarks?", "point": "人物疑问词 Who → 直接给出人名/身份"},
                        {"num": 10, "stem": "How did Tom feel after the activity?", "point": "感受疑问词 How → He felt tired but proud."},
                    ],
                },
            },
        },
        {
            "id": "zk_ls_retell_ask",
            "order": 3,
            "exam_part": "listening_speaking",
            "part_label": "佛山听说 · 30分",
            "section_no": "听说三",
            "score": 9,
            "modality": "listening_speaking",
            "skill": "listening_speaking",
            "excel_name": None,
            "display_name": "信息转述及询问",
            "short_name": "转述及询问",
            "grades": [9],
            "interaction_pattern": "retell_and_ask",
            "ui_tag": "转述 6分 + 询问 3分",
            "zhongkao_tier": "fs_listening_speaking_core",
            "blueprint_slot_id": "zk_03_retell_ask",
            "audit_status": "verified",
            "audit_verdict": "已纠偏并按官方最新分值核准（9分）",
            "audit_notes": "重要核准：原旧总控台误写为 12 分，按佛山官方考试说明实际为 9 分——第一节信息转述（6 分，听短文结合思维导图选点并口头转述）+ 第二节询问信息（2 句 × 1.5 分 = 3 分，按中文提示口头提问）。",
            "recommended_action": "已按 6+3=9 分标准建模，可直接挂接真题转述导图。",
            "summary": "听短文并借助思维导图/表格提示完成口头信息转述（6分），再根据中文提示口头提出 2 个英文问题（3分）。",
            "format_spec": {
                "itemCount": "信息转述 6 分 + 询问 2 句 3 分 = 9 分",
                "response": "人机对话口头转述（50秒）+ 提问 2 句",
                "examRole": "佛山中考听说第三大题",
            },
            "sample_image": None,
            "source_origin": "verified_official_spec_template",
            "rendered_sample": {
                "template": "ls_retell_ask",
                "superHeading": "Part I · 佛山市中考英语听说考试（满分 30 分）",
                "heading": "三、信息转述及询问（共 9 分）",
                "audioMeta": "录音播放 2 遍 · 转述准备 50 秒 · 录音 50 秒",
                "instruction": "第一节信息转述（6分）：你将听到一段关于 Li Hua 参加环保骑行活动的介绍，请根据所听内容和思维导图提示转述关键信息。第二节询问信息（3分）：你希望了解更多信息，请根据中文提示向 Li Hua 提出两个问题。",
                "pointToggleLabel": "显示转述得分点与提问规范",
                "mindmap": {
                    "root": "Li Hua's Green Cycling Day",
                    "branches": [
                        {"title": "1. Time & Place", "items": ["• Last Sunday / Saturday", "• Qiandeng Lake Park"]},
                        {"title": "2. Activities", "items": ["• Rode bikes for 10 km", "• Picked up plastic bottles", "• Gave out green leaflets"]},
                        {"title": "3. Feeling & Plan", "items": ["• Meaningful & energetic", "• Join again next month"]},
                    ],
                },
                "retellStarter": "You can begin like this: Last Sunday, Li Hua took part in a green cycling activity...",
                "askPrompts": [
                    {"num": 1, "cn": "你想知道这次骑行活动一共有多少名学生参加，你问 Li Hua：", "point": "参考：How many students took part in the cycling activity?（注意过去时与疑问语序）"},
                    {"num": 2, "cn": "你想知道参加活动前需要准备些什么，你问 Li Hua：", "point": "参考：What do we need to prepare before joining the activity?"},
                ],
            },
        },
        {
            "id": "w_read_grammar_cloze",
            "order": 4,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试一",
            "score": 10,
            "modality": "written",
            "skill": "reading",
            "excel_name": src_by_id["w_read_grammar_cloze"].get("excelName"),
            "display_name": "语法选择（语篇三选一）",
            "short_name": "语法选择",
            "grades": [9],
            "interaction_pattern": "passage_choice",
            "ui_tag": "10×1 = 10分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_04_grammar_cloze",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考笔试第一大题（10分）",
            "audit_notes": "题型结构与 2025 广东中考笔试第一大题完全一致（10 小题 × 1 分 = 10 分，语篇三选一）。当前内置原库样题偏基础，后续导入近 5 年真题卷后可直接替换。",
            "recommended_action": "已纳入标准一套卷，保留高清渲染与真题原图双视图。",
            "summary": "广东中考笔试第一大题。在完整短文语境中设置 10 处语法空缺，三选一综合考查代词、冠词、介词、连词、时态语态、非谓语及从句。",
            "format_spec": {
                "itemCount": "10 题 × 1 分 = 10 分",
                "response": "A / B / C 三选一",
                "examRole": "广东中考笔试第一大题",
            },
            "sample_image": copy_img("w_read_grammar_cloze"),
            "source_origin": "zhongkao_english_hub_taxonomy",
            "rendered_sample": src_by_id["w_read_grammar_cloze"].get("renderedSample"),
        },
        {
            "id": "w_read_semantic_cloze",
            "order": 5,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试二",
            "score": 10,
            "modality": "written",
            "skill": "reading",
            "excel_name": src_by_id["w_read_semantic_cloze"].get("excelName"),
            "display_name": "完形填空（语篇四选一）",
            "short_name": "完形填空",
            "grades": [9],
            "interaction_pattern": "passage_choice",
            "ui_tag": "10×1 = 10分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_05_semantic_cloze",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考笔试第二大题（10分）",
            "audit_notes": "题型结构与 2025 广东中考笔试第二大题完全一致（10 小题 × 1 分 = 10 分，语篇四选一），重点考查实词词义辨析、上下文复现线索与情感转折。",
            "recommended_action": "已纳入标准一套卷，保留高清渲染与真题原图双视图。",
            "summary": "广东中考笔试第二大题，10 小题四选一，侧重上下文复现线索、动词/形容词/名词辨析与叙事逻辑。",
            "format_spec": {
                "itemCount": "10 题 × 1 分 = 10 分",
                "response": "A / B / C / D 四选一",
                "examRole": "广东中考笔试第二大题",
            },
            "sample_image": copy_img("w_read_semantic_cloze"),
            "source_origin": "zhongkao_english_hub_taxonomy",
            "rendered_sample": src_by_id["w_read_semantic_cloze"].get("renderedSample"),
        },
        {
            "id": "w_read_comprehension",
            "order": 6,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试三 A/B",
            "score": 20,
            "modality": "written",
            "skill": "reading",
            "excel_name": src_by_id["w_read_comprehension"].get("excelName"),
            "display_name": "阅读理解 A/B 篇（四选一）",
            "short_name": "阅读 A/B 篇",
            "grades": [9],
            "interaction_pattern": "single_choice",
            "ui_tag": "10×2 = 20分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_06_reading_ab",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考阅读 A/B 篇（20分）",
            "audit_notes": "广东中考第三大题总计 30 分，已按实战拆分为本项 A/B 篇四选一（A篇应用文图表 5题 + B篇科普/跨学科/记叙 5题 = 20分）以及下一项 C 篇配对阅读（10分），完整还原全卷 30 分结构。",
            "recommended_action": "当前样题展示 A 篇图表阅读，后续可按年份补充 B 篇跨学科说明文。",
            "summary": "包含 A 篇应用文/图表（5×2=10分）与 B 篇说明/记叙文（5×2=10分），考查细节检索、词义猜测、推理判断与文章结构。",
            "format_spec": {
                "itemCount": "A篇 5 题 + B篇 5 题 = 20 分",
                "response": "A / B / C / D 四选一",
                "examRole": "广东中考笔试第三大题 A/B 篇",
            },
            "sample_image": copy_img("w_read_comprehension"),
            "source_origin": "zhongkao_english_hub_taxonomy",
            "rendered_sample": src_by_id["w_read_comprehension"].get("renderedSample"),
        },
        {
            "id": "w_read_info_matching",
            "order": 7,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试三 C",
            "score": 10,
            "modality": "written",
            "skill": "reading",
            "excel_name": None,
            "display_name": "阅读理解 C 篇 · 配对阅读",
            "short_name": "C篇 配对阅读",
            "grades": [9],
            "interaction_pattern": "matching",
            "ui_tag": "左5配右7 · 10分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_07_reading_c_match",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考阅读 C 篇真题形态（10分）",
            "audit_notes": "已核查 2025 广东省中考英语真题：第三大题 C 篇依然是经典的「配对阅读（左栏 5 则需求/指引，右栏 7 个对应选项 A–G，2 项多余）」，占 5×2=10 分（非外省七选五还原句子）。",
            "recommended_action": "已按 2025 广东真题结构建立高清双栏配对模板。",
            "summary": "广东中考特色阅读 C 篇：左栏给出 5 个人物需求或指引，右栏给出 7 项具体介绍（A–G），选出最佳匹配（2 项多余）。",
            "format_spec": {
                "itemCount": "5 题 × 2 分 = 10 分",
                "response": "左栏 5 项匹配右栏 A–G（7选5）",
                "examRole": "广东中考笔试第三大题 C 篇",
            },
            "sample_image": None,
            "source_origin": "verified_official_spec_template",
            "rendered_sample": {
                "template": "info_matching",
                "heading": "三、阅读理解 · C 篇 配对阅读（共 5 小题，每小题 2 分，共 10 分）",
                "instruction": "配对阅读。左栏是五位同学的周末学习或实践需求，右栏是七个本地文化与科技场馆的简介。请为每位同学选择最合适的一个场馆，并将答题卡上对应题目所选的选项涂黑。",
                "pointToggleLabel": "显示 5 组同义替换定位词",
                "leftItems": [
                    {"num": 61, "text": "Chen Wei wants to learn how traditional Lingnan pottery is shaped and fired by hand.", "match": "C", "point": "关键词：pottery / shaped by hand → 对应 C（Nanfeng Ancient Kiln）"},
                    {"num": 62, "text": "Lin Yue is preparing a science poster about space rockets and wants to try a VR moon walk.", "match": "E", "point": "关键词：space rockets / VR moon walk → 对应 E（Foshan Science Museum）"},
                    {"num": 63, "text": "Mike, an exchange student, hopes to watch a real lion dance show and learn basic kung fu moves.", "match": "A", "point": "关键词：lion dance / kung fu → 对应 A（Ancestral Temple Cultural Hall）"},
                    {"num": 64, "text": "Su Mei loves quiet reading and needs a place with free English magazines and study desks.", "match": "F", "point": "关键词：quiet reading / English magazines → 对应 F（City Public Library 3F）"},
                    {"num": 65, "text": "Zhao Peng wants to volunteer outdoors this Sunday by planting trees near a wetland park.", "match": "B", "point": "关键词：volunteer outdoors / planting trees → 对应 B（Green Wetland Eco-Club）"},
                ],
                "rightItems": [
                    {"label": "A", "title": "Ancestral Temple Cultural Hall", "text": "Daily lion dance performances at 10:00 and 14:30, plus a 40-minute beginner martial arts workshop for visitors."},
                    {"label": "B", "title": "Green Wetland Eco-Club", "text": "Weekend youth volunteer programme! Join us this Sunday to plant young trees and record wetland birds."},
                    {"label": "C", "title": "Nanfeng Ancient Kiln Studio", "text": "A 500-year-old dragon kiln where teenagers can make clay bowls on a wheel and learn traditional firing methods."},
                    {"label": "D", "title": "Cantonese Dim Sum Kitchen", "text": "Hands-on weekend cooking class teaching families how to wrap shrimp dumplings and bake egg tarts."},
                    {"label": "E", "title": "Foshan Science Museum", "text": "Features a new aerospace hall with rocket models and an interactive VR experience of walking on the moon."},
                    {"label": "F", "title": "City Public Library (3F)", "text": "A peaceful reading zone offering over 200 English newspapers, graded novels, and quiet self-study tables."},
                    {"label": "G", "title": "Youth Symphony Centre", "text": "Open rehearsals every Saturday evening for middle school students interested in violin and cello music."},
                ],
            },
        },
        {
            "id": "w_read_word_cloze_12to10",
            "order": 8,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试四",
            "score": 15,
            "modality": "written",
            "skill": "reading",
            "excel_name": src_by_id["w_read_word_cloze_12to10"].get("excelName"),
            "display_name": "短文填空（12选10选词变形）",
            "short_name": "短文填空 12选10",
            "grades": [9],
            "interaction_pattern": "fill_blank",
            "ui_tag": "10×1.5 = 15分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_08_word_cloze",
            "audit_status": "verified",
            "audit_verdict": "2023–2025 广东统考笔试第四大题（15分）",
            "audit_notes": "2023 年起广东省中考短文填空正式升级为「12选10选词并用正确形式填空」（每空 1.5 分，共 15 分，2 词多余），2024–2025 稳定沿用。",
            "recommended_action": "已纳入标准一套卷，保留高清渲染与真题原图双视图。",
            "summary": "广东中考笔试第四大题，从 12 个备选词中选 10 词并用正确形式填空（每空一词，每词仅用一次，2 词多余）。",
            "format_spec": {
                "itemCount": "10 题 × 1.5 分 = 15 分",
                "response": "12 选 10 词形变化填空",
                "examRole": "广东中考笔试第四大题",
            },
            "sample_image": copy_img("w_read_word_cloze_12to10"),
            "source_origin": "zhongkao_english_hub_taxonomy",
            "rendered_sample": src_by_id["w_read_word_cloze_12to10"].get("renderedSample"),
        },
        {
            "id": "w_read_answer_questions",
            "order": 9,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试五 A",
            "score": 10,
            "modality": "written",
            "skill": "reading",
            "excel_name": None,
            "display_name": "读写综合 · A. 回答问题",
            "short_name": "A. 回答问题",
            "grades": [9],
            "interaction_pattern": "short_answer",
            "ui_tag": "5×2 = 10分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_09_answer_questions",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考笔试第五大题 A 节（10分）",
            "audit_notes": "广东中考笔试「读写综合（25分）」分为 A 节回答问题（5×2=10分）与 B 节书面表达（15分），两节同主题联动。原 41 题型库漏建本项，现已按广东真题标准补齐高清样题。",
            "recommended_action": "已补齐标准高清样题与评分红线，与 B 节书面表达组成完整 25 分读写综合。",
            "summary": "阅读约 220 词主题短文，用规范英文简答或完整句子回答 5 个问题（5×2=10分），为后续同主题书面表达铺垫语境。",
            "format_spec": {
                "itemCount": "5 题 × 2 分 = 10 分",
                "response": "英文简答 / 完整句子作答",
                "examRole": "广东中考笔试第五大题 A 节",
            },
            "sample_image": None,
            "source_origin": "verified_official_spec_template",
            "rendered_sample": {
                "template": "answer_questions",
                "superHeading": "五、读写综合（本大题分为 A、B 两部分，共 25 分）",
                "heading": "A. 回答问题（本题共 5 小题，每小题 2 分，共 10 分）",
                "instruction": "请阅读下面短文，根据所提供的信息，回答五个问题，并将答案写在答题卡对应题目的答题位置上。要求所写答案语法正确、信息完整切题。",
                "pointToggleLabel": "显示 5 题参考答案与扣分红线",
                "paragraphs": [
                    "Last semester, Jack, a Grade 9 student, felt stressed because he could not balance his study and hobbies. Every evening after school, he spent almost two hours playing mobile games to relax. As a result, he often stayed up past midnight to finish his homework and felt sleepy in class the next morning.",
                    "Things began to change when his class teacher, Ms. Chen, noticed his tiredness and had a warm talk with him. Instead of blaming him, she invited him to try a \"30-Minute Rule\"—finishing his most difficult homework first and keeping screen time under 30 minutes on weekdays. She also suggested joining the school basketball club twice a week to release stress in a healthier way.",
                    "After following the plan for one month, Jack improved his math grades and became much more energetic. He shared his story on the school forum, hoping to encourage other teenagers who face the same problem."
                ],
                "questions": [
                    {"num": 76, "stem": "Why did Jack feel stressed last semester?", "answer": "Because he could not balance his study and hobbies.", "point": "Why 提问必用 Because 引导，或完整陈述原因"},
                    {"num": 77, "stem": "How long did Jack spend playing mobile games every evening?", "answer": "Almost two hours. / He spent almost two hours playing mobile games.", "point": "数量细节精准，不可遗漏 almost"},
                    {"num": 78, "stem": "Who noticed Jack's tiredness and talked with him?", "answer": "His class teacher, Ms. Chen.", "point": "人物定位直接准确，大小写拼写零失误"},
                    {"num": 79, "stem": "How often did Ms. Chen suggest joining the school basketball club?", "answer": "Twice a week.", "point": "频率副词短语，注意拼写 twice"},
                    {"num": 80, "stem": "Where did Jack share his story after following the plan?", "answer": "On the school forum.", "point": "Where 提问简答必须保留介词 On（漏介词扣 0.5 分）"},
                ],
            },
        },
        {
            "id": "w_write_mindmap_essay",
            "order": 10,
            "exam_part": "written",
            "part_label": "广东笔试 · 90分",
            "section_no": "笔试五 B",
            "score": 15,
            "modality": "written",
            "skill": "writing",
            "excel_name": src_by_id["w_write_mindmap_essay"].get("excelName"),
            "display_name": "读写综合 · B. 书面表达",
            "short_name": "B. 书面表达",
            "grades": [9],
            "interaction_pattern": "essay_writing",
            "ui_tag": "1篇约80词 = 15分",
            "zhongkao_tier": "gd_written_core",
            "blueprint_slot_id": "zk_10_essay",
            "audit_status": "verified",
            "audit_verdict": "2025 广东统考笔试第五大题 B 节（15分）",
            "audit_notes": "思维导图提示类书面表达（约 80 词，15 分）是近年广东省中考笔试第五大题 B 节的绝对主流命题形态，与 A 节回答问题同主题衔接。",
            "recommended_action": "已纳入标准一套卷，保留高清渲染与真题原图双视图。",
            "summary": "广东中考主流作文形态，依据思维导图分支拓展信息完成约 80 词应用文/书信（内容分 6 分 + 语言分 9 分）。",
            "format_spec": {
                "itemCount": "1 篇 · 约 80 词 = 15 分",
                "response": "思维导图提示书面表达",
                "examRole": "广东中考笔试第五大题 B 节",
            },
            "sample_image": copy_img("w_write_mindmap_essay"),
            "source_origin": "zhongkao_english_hub_taxonomy",
            "rendered_sample": src_by_id["w_write_mindmap_essay"].get("renderedSample"),
        },
    ]

    scoring_standards: dict[str, dict] = {
        "zk_ls_imitation": {
            "mode": "人机评分 · 按档给分",
            "rules": [
                {"label": "语音与准确度", "detail": "元音饱满、重音正确，-s / -ed 等词尾发音清晰不吞音。"},
                {"label": "流畅与意群", "detail": "按意群连读停顿，语速自然，不回读、不卡顿。"},
                {"label": "扣分红线", "detail": "漏读/错词/长时间停顿按比例降档；未作答或无关内容 0 分。"},
            ],
        },
        "zk_ls_info_get": {
            "mode": "人机评分 · 逐题给分",
            "rules": [
                {"label": "听选信息（9分）", "detail": "6×1.5 分：选对且语音准确 1.5 分；选对语音一般 1 分；选错 0 分。"},
                {"label": "回答问题（6分）", "detail": "4×1.5 分：信息准确表述正确 1.5 分；较准确有小误 1 分；基本准确错误多 0.5 分；答错 0 分。"},
            ],
        },
        "zk_ls_retell_ask": {
            "mode": "人机评分 · 整体+要素",
            "rules": [
                {"label": "信息转述（6分）", "detail": "按内容完整性、语言准确性、表达连贯性综合分档；漏要点或人称/时态错位降档。"},
                {"label": "询问信息（3分）", "detail": "2×1.5 分：内容与疑问语序均正确 1.5 分；基本正确 1 分；错误多可理解 0.5 分；未问/无关 0 分。"},
            ],
        },
        "w_read_grammar_cloze": {
            "mode": "客观题 · 机读阅卷",
            "rules": [
                {"label": "计分方式", "detail": "每小题 1 分（共 10 题），选对得 1 分，错选、多选或不选均 0 分。"},
                {"label": "核心失分点", "detail": "主谓一致、时态语态呼应、固定介词/冠词及非谓语动词误判。"},
            ],
        },
        "w_read_semantic_cloze": {
            "mode": "客观题 · 机读阅卷",
            "rules": [
                {"label": "计分方式", "detail": "每小题 1 分（共 10 题），选对得 1 分，错选、多选或不选均 0 分。"},
                {"label": "核心失分点", "detail": "脱离语境按中文直译，忽略前后文复现线索与情感转折词。"},
            ],
        },
        "w_read_comprehension": {
            "mode": "客观题 · 机读阅卷",
            "rules": [
                {"label": "计分方式", "detail": "每小题 2 分（A 篇 5 题 + B 篇 5 题 = 20 分），选对得 2 分，错选/不选 0 分。"},
                {"label": "拉分关键", "detail": "单题权重最高：A 篇确保细节零失误，B 篇主攻词义猜测、推理判断与文章结构题。"},
            ],
        },
        "w_read_info_matching": {
            "mode": "客观题 · 机读阅卷",
            "rules": [
                {"label": "计分方式", "detail": "每小题 2 分（左 5 配右 7，2 项多余），选对得 2 分，错选/不选 0 分。"},
                {"label": "避坑要点", "detail": "须核对至少 2 处同义替换需求，避免只看单一表面关键词落入干扰项。"},
            ],
        },
        "w_read_word_cloze_12to10": {
            "mode": "主观题 · 人工网阅（按空给分）",
            "rules": [
                {"label": "满分（1.5分/空）", "detail": "选词正确、词形变化与首字母大小写完全无误。"},
                {"label": "扣 0.5 分（得 1 分）", "detail": "选词正确，但单复数/时态/词性变形错误或首字母大小写错误。"},
                {"label": "0 分红线", "detail": "选错词、单词拼写错误、一空填多词、超出 12 词方框范围均不得分。"},
            ],
        },
        "w_read_answer_questions": {
            "mode": "主观题 · 人工网阅（按题给分）",
            "rules": [
                {"label": "满分（2分/题）", "detail": "关键信息完整准确，人称、时态、介词与拼写规范（简答/完整句均可）。"},
                {"label": "扣 0.5–1 分", "detail": "信息正确但漏介词（Where/When）、人称/时态未转换、大小写或拼写小误，酌情扣 0.5–1 分。"},
                {"label": "0 分红线", "detail": "关键信息错误、答非所问或整段抄写无关原文均不得分。"},
            ],
        },
        "w_write_mindmap_essay": {
            "mode": "主观题 · 内容(6分) + 语言(9分)",
            "rules": [
                {"label": "内容分（6分）", "detail": "须完整覆盖思维导图全部要点并适度拓展，漏要点按项扣分，跑题降档。"},
                {"label": "语言分（9分 · 分档）", "detail": "一档 8–9 分（流畅丰富、极少错）；二档 6–7 分（较清、少量语法错）；三档 4–5 分；四档 0–3 分。"},
                {"label": "扣分红线", "detail": "字数明显不足（<60词）、照抄阅读原文、人称/时态跑偏、出现真实校名姓名均降档扣分。"},
            ],
        },
    }

    for q in canonical_10:
        q["scoring_standard"] = scoring_standards[q["id"]]

    # Verify total score == 120
    assert sum(q["score"] for q in canonical_10) == 120, "Total score must be 120!"
    return canonical_10, total_source_types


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

    return sheets["单词总表"][1:], sheets["提取说明"][1:]


# Canonical merge map for OCR artifacts & punctuation-variant title duplicates
LEMMA_MERGE_MAP: dict[str, tuple[str, str]] = {
    "n.": ("iron", "iron"),     # 8-A Unit 6 OCR artifact: "n. 铁" -> merged into existing "iron"
    "mr": ("mr.", "Mr."),
    "mr.": ("mr.", "Mr."),
    "mrs": ("mrs.", "Mrs."),
    "mrs.": ("mrs.", "Mrs."),
    "ms": ("ms.", "Ms."),
    "ms.": ("ms.", "Ms."),
}

# Verified Cambridge Dictionary UK IPA backfill (native entries first; split-word + weak-form merge for phrases without native entry)
# Tuple: (phonetic_uk, source_label, cambridge_url, force_override)
CAMBRIDGE_PHONETIC_BACKFILL: dict[str, tuple[str, str, str, bool]] = {
    # --- Single words & titles (Cambridge UK native) ---
    "chinese": ("/ˌtʃaɪˈniːz/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/chinese", False),
    "concert": ("/ˈkɒn.sət/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/concert", False),
    "do": ("/duː/（强读）；/də/（弱读）", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/do", False),
    "evening": ("/ˈiːv.nɪŋ/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/evening", False),
    "excuse": ("v. /ɪkˈskjuːz/；n. /ɪkˈskjuːs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/excuse", False),
    "fine": ("/faɪn/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/fine", False),
    "graduate": ("n. /ˈɡrædʒ.u.ət/；v. /ˈɡrædʒ.u.eɪt/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/graduate", False),
    "have": ("/hæv/（强读）；/həv/（弱读）", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/have", False),
    "he": ("/hiː/（强读）；/hi/（弱读）", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/he", False),
    "house": ("n. /haʊs/；v. /haʊz/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/house", False),
    "humor": ("/ˈhjuː.mə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/humour", False),
    "increase": ("v. /ɪnˈkriːs/；n. /ˈɪŋ.kriːs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/increase", False),
    "job": ("/dʒɒb/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/job", False),
    "live": ("v. /lɪv/；adj. /laɪv/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/live", False),
    "maths": ("/mæθs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/maths", False),
    "mother": ("/ˈmʌð.ə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/mother", False),
    "mouse": ("/maʊs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/mouse", False),
    "mouth": ("n. /maʊθ/；v. /maʊð/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/mouth", False),
    "mr.": ("/ˈmɪs.tə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/mr", True),
    "mrs.": ("/ˈmɪs.ɪz/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/mrs", True),
    "ms.": ("/mɪz/", "Cambridge UK (修正)", "https://dictionary.cambridge.org/pronunciation/english/ms", True),
    "neighbor": ("/ˈneɪ.bə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/neighbour", False),
    "nice": ("/naɪs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/nice", False),
    "ok": ("/ˌəʊˈkeɪ/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/ok", False),
    "olympic": ("/əˈlɪm.pɪk/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/olympic", False),
    "o’clock": ("/əˈklɒk/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/o-clock", False),
    "p.m.": ("/ˌpiːˈem/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/pm", False),
    "pe": ("/ˌpiːˈiː/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/pe", False),
    "ping-pong": ("/ˈpɪŋ.pɒŋ/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/ping-pong", False),
    "put": ("/pʊt/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/put", False),
    "read": ("/riːd/（原形）；/red/（过去式）", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/read", False),
    "repair": ("/rɪˈpeə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/repair", False),
    "report": ("/rɪˈpɔːt/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/report", False),
    "river": ("/ˈrɪv.ə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/river", False),
    "separate": ("adj. /ˈsep.(ə)r.ət/；v. /ˈsep.(ə)r.eɪt/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/separate", False),
    "subject": ("n. /ˈsʌb.dʒekt/；v. /səbˈdʒekt/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/subject", False),
    "tower": ("/ˈtaʊə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/tower", False),
    "tv": ("/ˌtiːˈviː/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/tv", False),
    "underground": ("adj./adv. /ˌʌn.dəˈɡraʊnd/；n. /ˈʌn.də.ɡraʊnd/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/underground", False),
    "use": ("v. /juːz/；n. /juːs/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/use", False),
    "wear": ("/weə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/wear", False),
    "windy": ("/ˈwɪn.di/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/windy", False),
    "x-ray": ("/ˈeks.reɪ/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/x-ray", False),

    # --- Phrases with native Cambridge UK entry ---
    "artificial intelligence": ("/ˌɑː.tɪ.fɪʃ.əl ɪnˈtel.ɪ.dʒəns/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/artificial-intelligence", False),
    "ice cream": ("/ˌaɪs ˈkriːm/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/ice-cream", False),
    "junior high": ("/ˌdʒuː.ni.ə ˈhaɪ/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/junior-high-school", False),
    "kung fu": ("/ˌkʌŋ ˈfuː/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/kung-fu", False),
    "per cent": ("/pəˈsent/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/percent", False),
    "physical education": ("/ˌfɪz.ɪ.kəl ed.jʊˈkeɪ.ʃən/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/physical-education", False),
    "roller coaster": ("/ˌrəʊ.lə ˈkəʊs.tə(r)/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/roller-coaster", False),
    "the silver screen": ("/ðə ˌsɪl.və ˈskriːn/", "Cambridge UK (补全)", "https://dictionary.cambridge.org/pronunciation/english/silver-screen", False),

    # --- Phrases assembled by splitting into words via Cambridge UK + weak forms ---
    "a bit": ("/ə bɪt/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/bit", False),
    "a great deal": ("/ə ɡreɪt diːl/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/deal", False),
    "a number of": ("/ə ˈnʌm.bər əv/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/number", False),
    "according to": ("/əˈkɔː.dɪŋ tuː/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/according", False),
    "against the law": ("/əˈɡenst ðə lɔː/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/law", False),
    "as dead as a dodo": ("/əz ded əz ə ˈdəʊ.dəʊ/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/dodo", False),
    "as happy as a clam": ("/əz ˈhæp.i əz ə klæm/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/clam", False),
    "clear your throat": ("/klɪə(r) jɔː(r) θrəʊt/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/throat", False),
    "corn silk": ("/kɔːn sɪlk/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/silk", False),
    "get lost": ("/ɡet lɒst/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/lost", False),
    "hold your breath": ("/həʊld jɔː(r) breθ/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/breath", False),
    "in fact": ("/ɪn fækt/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/fact", False),
    "in general": ("/ɪn ˈdʒen.(ə)r.(ə)l/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/general", False),
    "lend (sb) a hand": ("/lend (ˈsʌm.bə.di) ə hænd/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/lend", False),
    "lift sb's spirits": ("/lɪft ˈsʌm.bə.diz ˈspɪr.ɪts/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/spirit", False),
    "of course": ("/əv ˈkɔːs/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/course", False),
    "pay attention": ("/peɪ əˈten.ʃ(ə)n/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/attention", False),
    "places of interest": ("/ˈpleɪ.sɪz əv ˈɪn.trəst/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/interest", False),
    "point out": ("/pɔɪnt aʊt/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/point", False),
    "red scarf": ("/red skɑːf/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/scarf", False),
    "such as": ("/sʌtʃ æz/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/such", False),
    "take part in": ("/teɪk pɑːt ɪn/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/part", False),
    "teaching building": ("/ˈtiː.tʃɪŋ ˈbɪl.dɪŋ/", "Cambridge UK (拆词合并)", "https://dictionary.cambridge.org/pronunciation/english/teaching", False),
}


def clean_phonetic(raw: str) -> tuple[str, bool]:
    s = raw.strip()
    if not s:
        return "", False
    fixed = re.sub(r"\s+r/", "(r)/", s)
    fixed = re.sub(r"\s+r\s+", "(r) ", fixed)
    # Fix Cambridge UK HTML superscript-schwa artifacts: "/ˈeɪ.b ə l/" -> "/ˈeɪ.b(ə)l/", "/ˈkɒt.ə n/" -> "/ˈkɒt.(ə)n/"
    fixed = re.sub(r"\s+ə\s+", "(ə)", fixed)
    fixed = re.sub(r"\.ə\s+", ".(ə)", fixed)
    fixed = re.sub(r"\s{2,}", " ", fixed)
    return fixed, (fixed != s)


def make_word_id(lemma: str, used: set[str]) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", lemma.lower()).strip("_") or "entry"
    cand = f"w_{slug}"
    if cand in used:
        h = hashlib.sha1(lemma.encode("utf-8")).hexdigest()[:6]
        cand = f"w_{slug}_{h}"
    used.add(cand)
    return cand


def clean_vocab(vocab_raw: list[dict]) -> tuple[list[dict], list[dict], dict]:
    vol_word_has_unit: dict[tuple[str, str], list[str]] = defaultdict(list)
    for r in vocab_raw:
        vol = r.get("A", "").strip()
        unit = r.get("B", "").strip()
        w_low_raw = r.get("C", "").strip().lower()
        w_low = LEMMA_MERGE_MAP[w_low_raw][0] if w_low_raw in LEMMA_MERGE_MAP else w_low_raw
        if vol in ("7-A", "7-B", "8-A") and unit and unit not in ("Unit 8", "Unit 9", "Unit 10", "Unit 13"):
            if unit not in vol_word_has_unit[(vol, w_low)]:
                vol_word_has_unit[(vol, w_low)].append(unit)

    grouped: dict[str, list[dict]] = defaultdict(list)
    for r in vocab_raw:
        w_low_raw = r.get("C", "").strip().lower()
        target_lemma = LEMMA_MERGE_MAP[w_low_raw][0] if w_low_raw in LEMMA_MERGE_MAP else w_low_raw
        grouped[target_lemma].append(r)

    canonical_list: list[dict] = []
    occurrences_list: list[dict] = []
    used_ids: set[str] = set()
    stats = Counter()

    for lemma in sorted(grouped.keys()):
        rows = grouped[lemma]
        word_id = make_word_id(lemma, used_ids)

        if lemma in LEMMA_MERGE_MAP:
            display_word = LEMMA_MERGE_MAP[lemma][1]
        else:
            display_candidates = [r.get("C", "").strip() for r in rows if r.get("C", "").strip().lower() != "n."]
            display_word = Counter(display_candidates).most_common(1)[0][0]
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
        curriculum_orig_entries: list[str] = []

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

            mapped_pos = POS_MAP.get(pos_raw) or ([pos_raw] if pos_raw else [])
            if pos_raw and mapped_pos != [pos_raw]:
                pos_normalized_any = True
                stats["rows_pos_normalized"] += 1
            if pos_raw and pos_raw not in pos_raw_list:
                pos_raw_list.append(pos_raw)
            for p in mapped_pos:
                if p not in pos_canonical_set:
                    pos_canonical_set.append(p)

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

            if meaning and meaning not in meanings_zh:
                meanings_zh.append(meaning)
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

            if word_raw.lower() == "n.":
                dedup_status = "ocr_artifact_merged"
                has_dup_merged = True
                stats["rows_ocr_word_merged"] += 1
            elif vol == "义务教育主词表":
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

        # Apply verified Cambridge UK phonetic backfill (native or split-and-merge)
        phonetic_backfilled = False
        backfill = CAMBRIDGE_PHONETIC_BACKFILL.get(lemma)
        if backfill and (not phonetics_clean or backfill[3]):
            bf_ipa, bf_src, bf_url, _ = backfill
            phonetics_clean = [bf_ipa]
            phonetic_sources = [bf_src]
            cambridge_url = bf_url
            phonetic_backfilled = True
            if "拆词合并" in bf_src:
                stats["words_phonetic_backfilled_split"] += 1
            else:
                stats["words_phonetic_backfilled_native"] += 1

        if "初中新增" in stages_raw:
            stage, stage_label = "junior_new", "初中新增"
        elif "小学基础" in stages_raw:
            stage, stage_label = "primary_base", "小学基础"
        else:
            stage, stage_label = "textbook_untagged", "教材实出·待补学段"

        textbook_vols = [v for v in volumes if v != "义务教育主词表"]
        missing_unit_only = bool(textbook_vols) and len(units_clean) == 0

        qa_flags: list[str] = []
        if pos_normalized_any:
            qa_flags.append("pos_normalized")
        if phonetic_fixed_any:
            qa_flags.append("phonetic_space_fixed")
        if phonetic_backfilled:
            qa_flags.append("phonetic_backfilled_cambridge")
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
        auto_fixed = any(
            f in qa_flags for f in ("pos_normalized", "phonetic_space_fixed", "phonetic_backfilled_cambridge", "duplicate_merged")
        )
        qa_status = "needs_review" if needs_human else ("auto_fixed" if auto_fixed else "clean")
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
                "in_curriculum_master": "义务教育主词表" in volumes,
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

    assert all(w["phonetic_uk"] for w in canonical_list), "Still have missing phonetics!"
    return canonical_list, occurrences_list, dict(stats)


def build_qa_issues(qtypes: list[dict], vocab_canonical: list[dict], vocab_occ: list[dict], etl_stats: dict) -> dict:
    def ids_with_flag(flag: str) -> list[str]:
        return [w["word_id"] for w in vocab_canonical if flag in w["qa_flags"]]

    native_bf = etl_stats.get("words_phonetic_backfilled_native", 0)
    split_bf = etl_stats.get("words_phonetic_backfilled_split", 0)

    rules = [
        {
            "rule_id": "v_rule_phonetic_backfill",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": f"Cambridge UK 音标全量补齐（原生 {native_bf} 条 + 拆词弱读合并 {split_bf} 条，缺音标归零）",
            "description": "对原表全部缺失音标的单词（含多音词双读音）与词组完成 Cambridge UK 补全：高频固定词组优先采用 Cambridge 原生整条音标，其余词组按拆词查 Cambridge UK + 功能词弱读规则合并；同时修正 Ms. 误标读音并保留溯源来源。",
            "affected_words": len(ids_with_flag("phonetic_backfilled_cambridge")),
            "affected_rows": len([o for o in vocab_occ if not o["phonetic_raw"]]),
            "sample_ids": ids_with_flag("phonetic_backfilled_cambridge")[:12],
            "filter_flag": "phonetic_backfilled_cambridge",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_phonetic_space",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": "音标上标空格全面清洗（/…ə r/ → /…ə(r)/、/…b ə l/ → /…b(ə)l/）",
            "description": "已自动清洗 Cambridge 网页抓取遗留的尾随 r 空格及 107 处上标 ə 空格，原值保留于 phonetic_raw_list。",
            "affected_words": len(ids_with_flag("phonetic_space_fixed")),
            "affected_rows": etl_stats.get("rows_phonetic_fixed", 0),
            "sample_ids": ids_with_flag("phonetic_space_fixed")[:12],
            "filter_flag": "phonetic_space_fixed",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_pos_norm",
            "domain": "vocab",
            "severity": "auto_fixed",
            "title": "词性写法 36 种混杂 → 规范化枚举（16 类标准词性）",
            "description": "原始 Excel 混用 noun / 名词 / n.、adjective / 形容词 / adj.、verb / 动词 / v. 等，ETL 已统一映射至 pos_canonical，原值保留于 pos_raw_list。",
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
            "title": f"重复与 OCR 脏词条归并（2,674 行 → {len(vocab_canonical):,} 唯一主键）",
            "description": "已合并空单元影子重复、同单元词性/页码变体重复、Mr/Mr. / Mrs/Mrs. / Ms/Ms. 标点重复，并将 8-A OCR 脏词条「n. 铁」归并回「iron」；所有原始行完整保留于 vocab_occurrences。",
            "affected_words": len(ids_with_flag("duplicate_merged")),
            "affected_rows": etl_stats.get("rows_same_unit_dup", 0) + etl_stats.get("rows_empty_unit_shadow_dup", 0) + etl_stats.get("rows_ocr_word_merged", 0),
            "sample_ids": ids_with_flag("duplicate_merged")[:12],
            "filter_flag": "duplicate_merged",
            "batch_action": "approve_auto_fixed",
        },
        {
            "rule_id": "v_rule_ocr_unit",
            "domain": "vocab",
            "severity": "needs_review",
            "title": "7-A 单元号 OCR 异常（Unit 8 / 9 / 10 / 13 实为 Starter 页码）",
            "description": "外研社 2024 七上仅有 Starter + Unit 1–6，原表中 13 条记录被 OCR 误识别为 Unit 8/9/10/13，建议一键归正为 Starter。",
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
            "description": "233 个出现在 7-A/7-B/8-A 教材中的短语/词条未命中义务教育主词表，学段为空，可一键归类为「初中新增 + 教材拓展」。",
            "affected_words": len(ids_with_flag("missing_stage")),
            "affected_rows": len([o for o in vocab_occ if not o["stage_raw"]]),
            "sample_ids": ids_with_flag("missing_stage")[:12],
            "filter_flag": "missing_stage",
            "batch_action": "tag_untagged_as_junior",
        },
        {
            "rule_id": "q_rule_single_set_verified",
            "domain": "question_types",
            "severity": "auto_fixed",
            "title": "已按 2025–2026 官方最新标准精简为唯一一套 120 分中考卷（10 题型 + 评分标准）",
            "description": "保留佛山听说 3 大题（6+15+9=30分）与广东笔试 7 题型（90分），均含高清样题与官方/实战评分标准。",
            "affected_words": len(qtypes),
            "affected_rows": len(qtypes),
            "sample_ids": [q["id"] for q in qtypes],
            "filter_flag": "verified",
            "batch_action": "jump_qtypes",
        },
    ]
    return {"generated_at": datetime.now(timezone.utc).isoformat(), "rules": rules}


def build_books(vocab_canonical: list[dict]) -> tuple[dict, list[dict], list[dict]]:
    """
    Build normalized, extensible Textbook Library (书库) database from data/books/registry.json.
    Supports multiple publishers/series/grades and automatically computes relational vocab counts
    at both book (volume) and unit levels.
    """
    raw = json.loads(SOURCE_BOOK_REGISTRY.read_text(encoding="utf-8"))
    default_publisher = raw.get("publisher", "外语教学与研究出版社（FLTRP）")
    default_series = raw.get("series", "2024新版 义务教育教科书 · 初中英语")

    # Pre-index canonical vocab counts by volume and by clean unit key (e.g., "8-A Unit 1")
    vol_counts: Counter[str] = Counter()
    unit_counts: Counter[str] = Counter()
    for w in vocab_canonical:
        for vol in w.get("volumes") or []:
            vol_counts[vol] += 1
        for u in w.get("units_clean") or []:
            unit_counts[u] += 1

    # Pre-index decoded units by (book_id, section_id) and by book_id
    decoded_by_sec: dict[tuple[str, str], dict] = {}
    decoded_by_book: dict[str, list[dict]] = defaultdict(list)
    for du in DECODED_UNITS:
        du_url = f"./data/db/units/{du['unit_id']}.json"
        sections_list = du.get("sections") or []
        block_count = sum(len(s.get("blocks") or []) for s in sections_list)
        passage_count = sum(
            1 for s in sections_list for blk in (s.get("blocks") or []) if blk.get("type") == "passage"
        )
        du_summary = {
            "unit_id": du["unit_id"],
            "section_id": du["section_id"],
            "code": du["code"],
            "title": du["title"],
            "subtitle": du.get("subtitle", ""),
            "printed_pages": du.get("printed_pages", ""),
            "file_pages": du.get("file_pages", []),
            "section_count": len(sections_list),
            "block_count": block_count,
            "passage_count": passage_count,
            "note_count": len(du.get("language_notes") or []),
            "url": du_url,
        }
        decoded_by_sec[(du["book_id"], du["section_id"])] = du_summary
        decoded_by_book[du["book_id"]].append(du_summary)

    normalized_books: list[dict] = []
    flat_sections: list[dict] = []
    flat_pages: list[dict] = []
    publishers_seen: list[str] = []

    for rb in raw.get("books", []):
        book_id = rb["id"]
        publisher = rb.get("publisher") or default_publisher
        series = rb.get("series") or default_series
        if publisher not in publishers_seen:
            publishers_seen.append(publisher)

        code = rb["code"]
        status = rb.get("status", "planned")
        total_pages = int(rb.get("totalPages") or 0)
        linked_vocab_volume = code if vol_counts.get(code, 0) > 0 else None
        linked_vocab_count = vol_counts.get(code, 0)

        page_numbering = None
        assets = None
        if status == "available" and total_pages > 0:
            page_numbering = {
                "printed_page_offset": int(rb.get("printedPageOffset", 0)),
                "printed_page_min_file": int(rb.get("printedPageMinFile", 1)),
                "printed_page_max_file": int(rb.get("printedPageMaxFile", total_pages)),
                "front_single_pages": list(rb.get("frontSinglePages") or [1]),
                "back_single_pages": list(rb.get("backSinglePages") or [total_pages]),
                "special_labels": dict(rb.get("specialLabels") or {}),
            }
            assets = {
                "cover_image": rb.get("coverImage", f"./assets/books/{book_id}/thumbs/p001.webp"),
                "page_url_pattern": rb.get("pageUrlPattern", f"./assets/books/{book_id}/pages/p{{NNN}}.webp"),
                "thumb_url_pattern": rb.get("thumbUrlPattern", f"./assets/books/{book_id}/thumbs/p{{NNN}}.webp"),
            }

        toc_out: list[dict] = []
        sort_order = 0
        # Map file_index -> most specific section_id (prefer child over parent)
        page_to_section: dict[int, str] = {}

        for grp in rb.get("toc") or []:
            g_key = grp["group"]
            g_label = grp["groupLabel"]
            items_out: list[dict] = []

            for item in grp.get("items") or []:
                sort_order += 1
                sec_id = item["id"]
                start_f = int(item["startFile"])
                end_f = int(item.get("endFile") or start_f)
                item_code = item.get("code")
                vocab_unit_key = f"{code} {item_code}" if (g_key == "units" and item_code) else None
                item_vocab_cnt = unit_counts.get(vocab_unit_key, 0) if vocab_unit_key else 0

                flat_sections.append(
                    {
                        "section_id": sec_id,
                        "book_id": book_id,
                        "parent_section_id": None,
                        "group_key": g_key,
                        "group_label": g_label,
                        "code": item_code,
                        "title": item["title"],
                        "subtitle": item.get("subtitle"),
                        "start_file": start_f,
                        "end_file": end_f,
                        "page_label": item.get("pageLabel"),
                        "vocab_unit_key": vocab_unit_key,
                        "linked_vocab_count": item_vocab_cnt,
                        "sort_order": sort_order,
                    }
                )
                for fp in range(start_f, end_f + 1):
                    page_to_section[fp] = sec_id

                children_raw = item.get("children") or []
                children_out: list[dict] = []
                for idx, ch in enumerate(children_raw):
                    sort_order += 1
                    c_start = int(ch["startFile"])
                    c_end = (
                        int(children_raw[idx + 1]["startFile"]) - 1
                        if idx + 1 < len(children_raw)
                        else end_f
                    )
                    c_end = max(c_start, c_end)
                    children_out.append(
                        {
                            "section_id": ch["id"],
                            "title": ch["title"],
                            "start_file": c_start,
                            "end_file": c_end,
                            "page_label": ch.get("pageLabel"),
                        }
                    )
                    flat_sections.append(
                        {
                            "section_id": ch["id"],
                            "book_id": book_id,
                            "parent_section_id": sec_id,
                            "group_key": g_key,
                            "group_label": g_label,
                            "code": None,
                            "title": ch["title"],
                            "subtitle": None,
                            "start_file": c_start,
                            "end_file": c_end,
                            "page_label": ch.get("pageLabel"),
                            "vocab_unit_key": vocab_unit_key,
                            "linked_vocab_count": 0,
                            "sort_order": sort_order,
                        }
                    )
                    for fp in range(c_start, c_end + 1):
                        page_to_section[fp] = ch["id"]

                du_match = decoded_by_sec.get((book_id, sec_id))
                items_out.append(
                    {
                        "section_id": sec_id,
                        "code": item_code,
                        "title": item["title"],
                        "subtitle": item.get("subtitle"),
                        "start_file": start_f,
                        "end_file": end_f,
                        "page_label": item.get("pageLabel"),
                        "vocab_unit_key": vocab_unit_key,
                        "linked_vocab_count": item_vocab_cnt,
                        "decoded_unit_id": du_match["unit_id"] if du_match else None,
                        "decoded_unit_url": du_match["url"] if du_match else None,
                        "children": children_out,
                    }
                )

            toc_out.append(
                {
                    "group": g_key,
                    "group_label": g_label,
                    "items": items_out,
                }
            )

        # Build flat page rows for available books
        if status == "available" and total_pages > 0 and page_numbering and assets:
            offset = page_numbering["printed_page_offset"]
            min_f = page_numbering["printed_page_min_file"]
            max_f = page_numbering["printed_page_max_file"]
            special = page_numbering["special_labels"]
            for fp in range(1, total_pages + 1):
                nnn = f"{fp:03d}"
                printed_p = (fp - offset) if (min_f <= fp <= max_f) else None
                flat_pages.append(
                    {
                        "page_id": f"{book_id}_p{nnn}",
                        "book_id": book_id,
                        "file_index": fp,
                        "printed_page": printed_p,
                        "special_label": special.get(str(fp)),
                        "section_id": page_to_section.get(fp),
                        "image_url": assets["page_url_pattern"].replace("{NNN}", nnn),
                        "thumb_url": assets["thumb_url_pattern"].replace("{NNN}", nnn),
                    }
                )

        normalized_books.append(
            {
                "book_id": book_id,
                "publisher": publisher,
                "series": series,
                "code": code,
                "grade": rb["grade"],
                "short_label": rb.get("shortLabel", code),
                "stage": rb.get("stage", ""),
                "edition": rb.get("edition"),
                "status": status,
                "accent": rb.get("accent", "#2563eb"),
                "total_pages": total_pages,
                "linked_vocab_volume": linked_vocab_volume,
                "linked_vocab_count": linked_vocab_count,
                "summary": rb.get("summary", ""),
                "page_numbering": page_numbering,
                "assets": assets,
                "decoded_units": decoded_by_book.get(book_id, []),
                "toc": toc_out,
            }
        )

    avail_books = sum(1 for b in normalized_books if b["status"] == "available")
    catalog = {
        "schema_version": "1.1.0",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "total_books": len(normalized_books),
            "available_books": avail_books,
            "planned_books": len(normalized_books) - avail_books,
            "total_pages_indexed": len(flat_pages),
            "total_sections_indexed": len(flat_sections),
            "decoded_units_total": len(DECODED_UNITS),
            "publishers": publishers_seen,
        },
        "books": normalized_books,
    }
    return catalog, flat_sections, flat_pages


def build_grammar() -> tuple[list[dict], list[dict]]:
    """
    Merge the 60 canonical 2022 Curriculum Appendix 4 rows from source_zhongkao_grammar.csv
    with rich structured enrichments (FLTRP 8-A verbatim extractions + Guangdong Zhongkao standards).
    1 grammar knowledge point = 1 row.
    """
    enrichment = {**GRAMMAR_PART1, **GRAMMAR_PART2}
    assert len(enrichment) == 60, f"Expected 60 grammar enrichments, got {len(enrichment)}"

    tier_labels = {
        "textbook_extracted": "8-A 原书精提取",
        "textbook_crossref": "8-A 关联参考 + 课标补全",
        "curriculum_standard": "课标 + 广东中考标准补全",
    }

    grammar_points: list[dict] = []
    grammar_links: list[dict] = []

    with SOURCE_GRAMMAR_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader, start=1):
            en = enrichment[idx]
            gid = f"gram_{idx:02d}_{en['slug']}"
            tier = en["source_tier"]
            refs = en.get("textbook_refs") or []

            # Record relational textbook links for SQLite
            for r_i, ref in enumerate(refs, start=1):
                grammar_links.append(
                    {
                        "link_id": f"{gid}_ref_{r_i}",
                        "grammar_id": gid,
                        "book_id": ref["book_id"],
                        "volume_code": ref["volume_code"],
                        "section_id": ref.get("section_id"),
                        "unit_label": ref["unit_label"],
                        "printed_pages": ref.get("printed_pages", ""),
                        "file_page": int(ref["file_page"]),
                        "ref_role": ref.get("ref_role", "grammar_guide"),
                    }
                )

            grammar_points.append(
                {
                    "grammar_id": gid,
                    "seq_no": idx,
                    "major_category": (row.get("大类") or "").strip(),
                    "sub_category": (row.get("分类") or "").strip(),
                    "name": (row.get("知识点") or "").strip(),
                    "curriculum_level": (row.get("课标要求") or "").strip(),
                    "curriculum_page": (row.get("课标印刷页") or "").strip(),
                    "grade_band": (row.get("适用学段") or "").strip(),
                    "source_tier": tier,
                    "source_tier_label": tier_labels[tier],
                    "core_summary": (row.get("核心讲解") or "").strip(),
                    "core_rules": list(en["core_rules"]),
                    "structure_formula": en["structure_formula"],
                    "rule_table": en.get("rule_table"),
                    "signal_words": list(en.get("signal_words") or []),
                    "examples": list(en["examples"]),
                    "exam_traps": list(en["exam_traps"]),
                    "exam_qtypes": list(en.get("exam_qtypes") or []),
                    "textbook_units_label": en.get("textbook_units_label", ""),
                    "textbook_refs": refs,
                    "remarks": en.get("remarks", ""),
                    "source_name": (row.get("来源") or "").strip(),
                    "source_url": (row.get("来源链接") or "").strip(),
                    "prep_notes": "",
                }
            )

    assert len(grammar_points) == 60, f"Expected 60 CSV grammar rows, got {len(grammar_points)}"
    return grammar_points, grammar_links


def write_grammar_csv(grammar_points: list[dict], out_path: Path) -> None:
    """
    Export the enriched 60-row Zhongkao Grammar CSV (UTF-8 with BOM for clean Excel/WPS/Feishu import).
    Organized left-to-right in 3 bands: Index/Progress -> Quick Formula/Signals -> Deep Teaching Content -> Provenance.
    """
    headers = [
        "序号",
        "大类",
        "分类",
        "知识点",
        "课标要求",
        "教材对应课次",
        "内容来源等级",
        "结构公式",
        "标志词与高频搭配",
        "中考高频题型",
        "核心讲解",
        "句型与变形对照表",
        "例句与中文",
        "易错提醒",
        "备课精修笔记",
        "备注",
        "课标印刷页",
        "适用学段",
        "来源",
        "来源链接",
        "grammar_id",
    ]
    with out_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        for g in grammar_points:
            rules_text = "\n".join(f"{i}. {r}" for i, r in enumerate(g["core_rules"], start=1))
            table_txt = ""
            if g.get("rule_table"):
                tb = g["rule_table"]
                header_line = " | ".join(tb["headers"])
                rows_fmt = [" | ".join(r).replace("\n", " / ") for r in tb["rows"]]
                table_txt = f"【{tb['caption']}】\n{header_line}\n" + "\n".join(rows_fmt)
            examples_text = "\n".join(
                f"{i}. {ex['en']} {ex['zh']}" + (f"（{ex['origin']}）" if ex.get("origin") else "")
                for i, ex in enumerate(g["examples"], start=1)
            )
            traps_text = "\n".join(f"{i}. {t}" for i, t in enumerate(g["exam_traps"], start=1))
            writer.writerow(
                [
                    f"#{g['seq_no']:02d}",
                    g["major_category"],
                    g["sub_category"],
                    g["name"],
                    g["curriculum_level"],
                    g["textbook_units_label"],
                    g["source_tier_label"],
                    g["structure_formula"],
                    "；".join(g["signal_words"]),
                    "、".join(g["exam_qtypes"]),
                    rules_text,
                    table_txt,
                    examples_text,
                    traps_text,
                    g.get("prep_notes", ""),
                    g["remarks"],
                    g["curriculum_page"],
                    g["grade_band"],
                    g["source_name"],
                    g["source_url"],
                    g["grammar_id"],
                ]
            )


def _collect_section_english_text(sec: dict) -> str:
    """Extract all English text inside a listening/written exam section for deterministic vocab coverage scanning."""
    chunks: list[str] = []
    for key in ("passage_display", "passage_text", "passage_title", "retell_starter", "model_retell", "model_essay", "starter"):
        if sec.get(key):
            chunks.append(str(sec[key]))
    for para in sec.get("passage_paragraphs") or []:
        chunks.append(str(para))
    for ln in sec.get("tts_lines") or []:
        chunks.append(str(ln.get("text", "")))
    for dlg in sec.get("part_a_dialogues") or []:
        for ln in dlg.get("tts_lines") or []:
            chunks.append(str(ln.get("text", "")))
        for q in dlg.get("questions") or []:
            chunks.append(str(q.get("stem", "")))
            chunks.extend(str(o) for o in (q.get("options") or []))
    mono = sec.get("part_b_monologue")
    if mono:
        for ln in mono.get("tts_lines") or []:
            chunks.append(str(ln.get("text", "")))
        for q in mono.get("questions") or []:
            chunks.append(str(q.get("stem", "")))
            chunks.append(str(q.get("answer", "")))
    if sec.get("poster"):
        p = sec["poster"]
        chunks.append(str(p.get("heading", "")))
        for card in p.get("cards") or []:
            chunks.append(str(card.get("name", "")))
            chunks.append(str(card.get("detail", "")))
    for item in sec.get("left_items") or []:
        chunks.append(str(item.get("text", "")))
    for item in sec.get("right_items") or []:
        chunks.append(str(item.get("title", "")))
        chunks.append(str(item.get("text", "")))
    if sec.get("word_box"):
        chunks.append(" ".join(sec["word_box"]))
    for q in sec.get("questions") or []:
        if q.get("stem"):
            chunks.append(str(q["stem"]))
        if q.get("answer"):
            chunks.append(str(q["answer"]))
        opts = q.get("options")
        if isinstance(opts, dict):
            chunks.extend(str(v) for v in opts.values())
        elif isinstance(opts, list):
            chunks.extend(str(v) for v in opts)
    return " ".join(chunks)


def _build_word_forms_regex(words: list[dict]) -> tuple[re.Pattern, dict[str, dict]]:
    form_map: dict[str, dict] = {}
    forms: list[str] = []

    def add(surf: str, w: dict) -> None:
        k = surf.lower().strip()
        if len(k) < 2 or k in form_map:
            return
        form_map[k] = w
        forms.append(surf)

    for w in sorted(words, key=lambda x: len(x.get("display_word", "")), reverse=True):
        base = (w.get("display_word") or w.get("lemma") or "").strip()
        if not base:
            continue
        add(base, w)
        if " " in base:
            if base.lower().startswith("the "):
                add(base[4:], w)
            if base.lower() == "stick to":
                add("stuck to", w)
                add("sticks to", w)
                add("sticking to", w)
            continue
        lo = base.lower()
        if lo == "stick":
            for v in ("sticks", "stuck", "sticking"):
                add(v, w)
        if lo == "satisfied":
            add("satisfy", w)
        if lo == "quickly":
            add("quick", w)
        if lo == "truly":
            add("true", w)
        add(f"{base}s", w)
        if re.search(r"(s|x|z|ch|sh)$", base, re.I):
            add(f"{base}es", w)
        if base.endswith("y") and not re.search(r"[aeiou]y$", base, re.I):
            add(f"{base[:-1]}ies", w)
            add(f"{base[:-1]}ied", w)
        if base.endswith("e"):
            add(f"{base}d", w)
            if not base.endswith("ee"):
                add(f"{base[:-1]}ing", w)
        else:
            add(f"{base}ed", w)
            add(f"{base}ing", w)

    forms.sort(key=len, reverse=True)
    pat = re.compile(r"\b(" + "|".join(re.escape(f) for f in forms) + r")\b", re.I)
    return pat, form_map


def build_mock_exams(vocab_canonical: list[dict]) -> tuple[dict, list[dict], dict]:
    """
    Enrich mock exams with deterministic Layer-1 Unit Vocab coverage, Layer-2 canonical word_id links,
    and relational SQLite rows for exam_papers / exam_items / item_vocab_links.
    """
    vocab_by_lemma = {w["lemma"].lower(): w for w in vocab_canonical}
    enriched_exams: list[dict] = []
    registry_entries: list[dict] = []
    sqlite_papers: list[dict] = []
    sqlite_items: list[dict] = []
    sqlite_item_vocab: list[dict] = []

    for raw_exam in MOCK_EXAMS:
        exam = copy.deepcopy(raw_exam)
        paper_id = exam["paper_id"]
        unit_label = exam.get("unit_label", "")

        unit_words = [w for w in vocab_canonical if unit_label in (w.get("units_clean") or [])]
        pat, form_map = _build_word_forms_regex(unit_words) if unit_words else (None, {})

        word_hits: dict[str, dict] = {}
        sec_order = 0
        all_sections = (
            [(s, f"听说·{s['section_no']}") for s in (exam["parts"]["listening_speaking"].get("sections") or [])]
            + [(s, f"笔试·{s['section_no']}") for s in (exam["parts"]["written"].get("sections") or [])]
        )

        for sec, sec_label in all_sections:
            sec_order += 1
            item_id = f"{paper_id}_{sec['section_id']}"
            sec_text = _collect_section_english_text(sec)
            sec_word_counter: Counter[str] = Counter()

            if pat:
                for m in pat.finditer(sec_text):
                    w = form_map.get(m.group(0).lower())
                    if not w:
                        continue
                    wid = w["word_id"]
                    sec_word_counter[wid] += 1
                    if wid not in word_hits:
                        word_hits[wid] = {
                            "word_id": wid,
                            "display_word": w["display_word"],
                            "phonetic_uk": w.get("phonetic_uk", ""),
                            "pos_canonical": w.get("pos_canonical") or [],
                            "primary_meaning_zh": w.get("primary_meaning_zh", ""),
                            "locations": [],
                            "hit_count": 0,
                        }
                    word_hits[wid]["hit_count"] += 1
                    if sec_label not in word_hits[wid]["locations"]:
                        word_hits[wid]["locations"].append(sec_label)

            # Build Phase-2 SQLite exam_items & item_vocab_links rows
            sqlite_items.append(
                {
                    "item_id": item_id,
                    "paper_id": paper_id,
                    "question_type_id": sec["question_type_id"],
                    "blueprint_slot_id": sec.get("blueprint_slot_id"),
                    "section_order": sec_order,
                    "stem_text": sec.get("title", ""),
                    "passage_text": sec_text[:4000],
                    "answer_key_json": json.dumps(
                        [
                            {"num": q.get("num"), "answer": q.get("answer")}
                            for q in (sec.get("questions") or [])
                            if q.get("answer") is not None
                        ],
                        ensure_ascii=False,
                    ),
                    "knowledge_points_json": json.dumps(
                        sorted({q["grammar_id"] for q in (sec.get("questions") or []) if q.get("grammar_id")}),
                        ensure_ascii=False,
                    ),
                }
            )
            for wid, freq in sec_word_counter.items():
                sqlite_item_vocab.append(
                    {
                        "item_id": item_id,
                        "word_id": wid,
                        "role": "unit_core_hit",
                        "frequency": freq,
                    }
                )

        # Layer 1 sorted alphabetically
        layer1 = sorted(word_hits.values(), key=lambda x: x["display_word"].lower())
        missed = sorted(
            [w["display_word"] for w in unit_words if w["word_id"] not in word_hits],
            key=str.lower,
        )
        exam["vocab_sheet"]["layer1_unit_core"] = layer1

        # Enrich Layer 2 with canonical word_id if present in vocab_canonical
        for l2 in exam["vocab_sheet"].get("layer2_context_extract") or []:
            key = l2["word"].lower().replace("...", "").replace("(for)", "").strip()
            matched = vocab_by_lemma.get(key)
            l2["word_id"] = matched["word_id"] if matched else None

        cov_pct = round((len(layer1) / len(unit_words)) * 100, 1) if unit_words else 0.0
        exam["knowledge_overview"]["vocab_coverage"] = {
            "unit_label": unit_label,
            "unit_total": len(unit_words),
            "hit_count": len(layer1),
            "coverage_pct": cov_pct,
            "missed_words": missed,
            "layer2_count": len(exam["vocab_sheet"].get("layer2_context_extract") or []),
        }

        sqlite_papers.append(
            {
                "paper_id": paper_id,
                "year": 2026,
                "region": "佛山/广东",
                "exam_type": "unit_zhongkao_mock",
                "title": exam["title"],
                "total_score": float(exam["total_score"]),
                "source_ref": f"book:{exam['book_id']} unit:{exam['unit_id']}",
                "created_at": exam.get("created_at", datetime.now(timezone.utc).isoformat()),
            }
        )

        registry_entries.append(
            {
                "paper_id": paper_id,
                "book_id": exam["book_id"],
                "unit_id": exam["unit_id"],
                "unit_label": unit_label,
                "paper_code": exam["paper_code"],
                "title": exam["title"],
                "subtitle": exam["subtitle"],
                "region_standard": exam["region_standard"],
                "difficulty_label": exam["difficulty_label"],
                "difficulty_index": exam["difficulty_index"],
                "duration_minutes": exam["duration_minutes"],
                "total_score": exam["total_score"],
                "hot_topics": exam["hot_topics"],
                "cover_image": exam["cover_image"],
                "vocab_coverage_pct": cov_pct,
                "vocab_hit_count": len(layer1),
                "vocab_unit_total": len(unit_words),
                "has_tts": True,
                "url": f"./data/db/exams/{paper_id}.json",
            }
        )
        enriched_exams.append(exam)

    registry = {
        "schema_version": "1.0.0",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total_exams": len(registry_entries),
        "exams": registry_entries,
    }
    sqlite_rows = {
        "papers": sqlite_papers,
        "items": sqlite_items,
        "item_vocab": sqlite_item_vocab,
    }
    return registry, enriched_exams, sqlite_rows


def build_sqlite(
    blueprint: dict,
    qtypes: list[dict],
    vocab_canonical: list[dict],
    vocab_occ: list[dict],
    qa_issues: dict,
    books_catalog: dict,
    book_sections: list[dict],
    book_pages: list[dict],
    grammar_points: list[dict],
    grammar_links: list[dict],
    decoded_units: list[dict],
    sqlite_exam_rows: dict,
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
            exam_order INTEGER NOT NULL,
            exam_part TEXT NOT NULL,
            section_no TEXT NOT NULL,
            score REAL NOT NULL,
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
            scoring_standard_json TEXT,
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

        -- Textbook Library Tables (书库：支持多出版社/多册次平滑扩展)
        CREATE TABLE books (
            book_id TEXT PRIMARY KEY,
            publisher TEXT NOT NULL,
            series TEXT NOT NULL,
            code TEXT NOT NULL,
            grade TEXT NOT NULL,
            short_label TEXT NOT NULL,
            stage TEXT NOT NULL,
            edition TEXT,
            status TEXT NOT NULL,
            accent TEXT,
            total_pages INTEGER NOT NULL,
            linked_vocab_volume TEXT,
            linked_vocab_count INTEGER NOT NULL DEFAULT 0,
            summary TEXT,
            page_numbering_json TEXT,
            assets_json TEXT
        );

        CREATE TABLE book_sections (
            section_id TEXT PRIMARY KEY,
            book_id TEXT NOT NULL,
            parent_section_id TEXT,
            group_key TEXT NOT NULL,
            group_label TEXT NOT NULL,
            code TEXT,
            title TEXT NOT NULL,
            subtitle TEXT,
            start_file INTEGER NOT NULL,
            end_file INTEGER NOT NULL,
            page_label TEXT,
            vocab_unit_key TEXT,
            linked_vocab_count INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL,
            FOREIGN KEY (book_id) REFERENCES books(book_id),
            FOREIGN KEY (parent_section_id) REFERENCES book_sections(section_id)
        );

        CREATE TABLE book_pages (
            page_id TEXT PRIMARY KEY,
            book_id TEXT NOT NULL,
            file_index INTEGER NOT NULL,
            printed_page INTEGER,
            special_label TEXT,
            section_id TEXT,
            image_url TEXT NOT NULL,
            thumb_url TEXT NOT NULL,
            UNIQUE (book_id, file_index),
            FOREIGN KEY (book_id) REFERENCES books(book_id),
            FOREIGN KEY (section_id) REFERENCES book_sections(section_id)
        );

        -- Grammar Knowledge Base Tables (中考60条语法总库 + 教材页码关联表)
        CREATE TABLE grammar_points (
            grammar_id TEXT PRIMARY KEY,
            seq_no INTEGER NOT NULL UNIQUE,
            major_category TEXT NOT NULL,
            sub_category TEXT NOT NULL,
            name TEXT NOT NULL,
            curriculum_level TEXT NOT NULL,
            curriculum_page TEXT,
            grade_band TEXT,
            source_tier TEXT NOT NULL,
            source_tier_label TEXT NOT NULL,
            core_summary TEXT NOT NULL,
            core_rules_json TEXT NOT NULL,
            structure_formula TEXT NOT NULL,
            rule_table_json TEXT,
            signal_words_json TEXT NOT NULL,
            examples_json TEXT NOT NULL,
            exam_traps_json TEXT NOT NULL,
            exam_qtypes_json TEXT NOT NULL,
            textbook_units_label TEXT,
            remarks TEXT,
            source_name TEXT,
            source_url TEXT,
            prep_notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE grammar_textbook_links (
            link_id TEXT PRIMARY KEY,
            grammar_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            volume_code TEXT NOT NULL,
            section_id TEXT,
            unit_label TEXT NOT NULL,
            printed_pages TEXT,
            file_page INTEGER NOT NULL,
            ref_role TEXT NOT NULL,
            FOREIGN KEY (grammar_id) REFERENCES grammar_points(grammar_id),
            FOREIGN KEY (book_id) REFERENCES books(book_id),
            FOREIGN KEY (section_id) REFERENCES book_sections(section_id)
        );

        -- Decoded Textbook Unit Tables (单元原文解码重组：课文语篇表 + 教学模块块表)
        CREATE TABLE unit_passages (
            passage_id TEXT PRIMARY KEY,
            unit_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            section_id TEXT NOT NULL,
            title TEXT NOT NULL,
            title_zh TEXT,
            printed_pages TEXT,
            file_page INTEGER,
            paragraphs_json TEXT NOT NULL,
            full_text_en TEXT NOT NULL,
            full_text_zh TEXT NOT NULL,
            FOREIGN KEY (book_id) REFERENCES books(book_id),
            FOREIGN KEY (section_id) REFERENCES book_sections(section_id)
        );

        CREATE TABLE unit_blocks (
            block_id TEXT PRIMARY KEY,
            unit_id TEXT NOT NULL,
            book_id TEXT NOT NULL,
            section_id TEXT NOT NULL,
            block_type TEXT NOT NULL,
            activity_no TEXT,
            printed_page TEXT,
            file_page INTEGER,
            sort_order INTEGER NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (book_id) REFERENCES books(book_id),
            FOREIGN KEY (section_id) REFERENCES book_sections(section_id)
        );

        -- Phase 2 Extension Tables (Real Past Papers & Word-Item Links)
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
            role TEXT NOT NULL,
            frequency INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY (item_id, word_id, role),
            FOREIGN KEY (item_id) REFERENCES exam_items(item_id),
            FOREIGN KEY (word_id) REFERENCES vocab_canonical(word_id)
        );

        CREATE INDEX idx_vocab_stage ON vocab_canonical(stage);
        CREATE INDEX idx_vocab_qa_status ON vocab_canonical(qa_status);
        CREATE INDEX idx_occ_word_id ON vocab_occurrences(word_id);
        CREATE INDEX idx_occ_volume ON vocab_occurrences(volume);
        CREATE INDEX idx_books_status ON books(status);
        CREATE INDEX idx_book_sections_book ON book_sections(book_id);
        CREATE INDEX idx_book_pages_book ON book_pages(book_id, file_index);
        CREATE INDEX idx_grammar_category ON grammar_points(major_category, sub_category);
        CREATE INDEX idx_grammar_tier ON grammar_points(source_tier);
        CREATE INDEX idx_grammar_links_gid ON grammar_textbook_links(grammar_id);
        CREATE INDEX idx_unit_passages_unit ON unit_passages(unit_id, section_id);
        CREATE INDEX idx_unit_blocks_unit ON unit_blocks(unit_id, section_id, sort_order);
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
            "INSERT INTO question_types VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                q["id"],
                q["order"],
                q["exam_part"],
                q["section_no"],
                q["score"],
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
                json.dumps(q["scoring_standard"], ensure_ascii=False) if q.get("scoring_standard") else None,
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

    for b in books_catalog["books"]:
        cur.execute(
            "INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                b["book_id"],
                b["publisher"],
                b["series"],
                b["code"],
                b["grade"],
                b["short_label"],
                b["stage"],
                b["edition"],
                b["status"],
                b["accent"],
                b["total_pages"],
                b["linked_vocab_volume"],
                b["linked_vocab_count"],
                b["summary"],
                json.dumps(b["page_numbering"], ensure_ascii=False) if b["page_numbering"] else None,
                json.dumps(b["assets"], ensure_ascii=False) if b["assets"] else None,
            ),
        )

    for s in book_sections:
        cur.execute(
            "INSERT INTO book_sections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                s["section_id"],
                s["book_id"],
                s["parent_section_id"],
                s["group_key"],
                s["group_label"],
                s["code"],
                s["title"],
                s["subtitle"],
                s["start_file"],
                s["end_file"],
                s["page_label"],
                s["vocab_unit_key"],
                s["linked_vocab_count"],
                s["sort_order"],
            ),
        )

    for p in book_pages:
        cur.execute(
            "INSERT INTO book_pages VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                p["page_id"],
                p["book_id"],
                p["file_index"],
                p["printed_page"],
                p["special_label"],
                p["section_id"],
                p["image_url"],
                p["thumb_url"],
            ),
        )

    for g in grammar_points:
        cur.execute(
            "INSERT INTO grammar_points VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                g["grammar_id"],
                g["seq_no"],
                g["major_category"],
                g["sub_category"],
                g["name"],
                g["curriculum_level"],
                g["curriculum_page"],
                g["grade_band"],
                g["source_tier"],
                g["source_tier_label"],
                g["core_summary"],
                json.dumps(g["core_rules"], ensure_ascii=False),
                g["structure_formula"],
                json.dumps(g["rule_table"], ensure_ascii=False) if g.get("rule_table") else None,
                json.dumps(g["signal_words"], ensure_ascii=False),
                json.dumps(g["examples"], ensure_ascii=False),
                json.dumps(g["exam_traps"], ensure_ascii=False),
                json.dumps(g["exam_qtypes"], ensure_ascii=False),
                g["textbook_units_label"],
                g["remarks"],
                g["source_name"],
                g["source_url"],
                g["prep_notes"],
            ),
        )

    for lk in grammar_links:
        cur.execute(
            "INSERT INTO grammar_textbook_links VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                lk["link_id"],
                lk["grammar_id"],
                lk["book_id"],
                lk["volume_code"],
                lk["section_id"],
                lk["unit_label"],
                lk["printed_pages"],
                lk["file_page"],
                lk["ref_role"],
            ),
        )

    for du in decoded_units:
        unit_id = du["unit_id"]
        book_id = du["book_id"]
        sort_idx = 0
        for sec in du.get("sections") or []:
            sec_id = sec["section_id"]
            for blk in sec.get("blocks") or []:
                sort_idx += 1
                cur.execute(
                    "INSERT INTO unit_blocks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        blk["block_id"],
                        unit_id,
                        book_id,
                        sec_id,
                        blk["type"],
                        str(blk["activity_no"]) if blk.get("activity_no") is not None else None,
                        blk.get("printed_page"),
                        blk.get("file_page"),
                        sort_idx,
                        json.dumps(blk, ensure_ascii=False),
                    ),
                )
                if blk["type"] == "passage":
                    paras = blk.get("paragraphs") or []
                    en_paras: list[str] = []
                    zh_paras: list[str] = []
                    for p in paras:
                        sents = p.get("sentences") or []
                        en_paras.append(" ".join(s.get("en", "").strip() for s in sents if s.get("en")))
                        zh_paras.append("".join(s.get("zh", "").strip() for s in sents if s.get("zh")))
                    cur.execute(
                        "INSERT INTO unit_passages VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            blk["block_id"],
                            unit_id,
                            book_id,
                            sec_id,
                            blk.get("title", ""),
                            blk.get("title_zh", ""),
                            blk.get("printed_page", ""),
                            blk.get("file_page"),
                            json.dumps(paras, ensure_ascii=False),
                            "\n\n".join(en_paras),
                            "\n\n".join(zh_paras),
                        ),
                    )

    for p in sqlite_exam_rows.get("papers") or []:
        cur.execute(
            "INSERT INTO exam_papers VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                p["paper_id"],
                p["year"],
                p["region"],
                p["exam_type"],
                p["title"],
                p["total_score"],
                p["source_ref"],
                p["created_at"],
            ),
        )

    for it in sqlite_exam_rows.get("items") or []:
        cur.execute(
            "INSERT INTO exam_items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                it["item_id"],
                it["paper_id"],
                it["question_type_id"],
                it["blueprint_slot_id"],
                it["section_order"],
                it["stem_text"],
                it["passage_text"],
                it["answer_key_json"],
                it["knowledge_points_json"],
            ),
        )

    for iv in sqlite_exam_rows.get("item_vocab") or []:
        cur.execute(
            "INSERT INTO item_vocab_links VALUES (?, ?, ?, ?)",
            (
                iv["item_id"],
                iv["word_id"],
                iv["role"],
                iv["frequency"],
            ),
        )

    conn.commit()
    conn.close()


def main() -> None:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    (DB_DIR / "units").mkdir(parents=True, exist_ok=True)
    (DB_DIR / "exams").mkdir(parents=True, exist_ok=True)
    SCHEMA_DIR.mkdir(parents=True, exist_ok=True)

    blueprint = build_exam_blueprint()
    qtypes, total_source_qtypes = build_question_types()
    vocab_raw, notes_raw = read_excel_rows()
    vocab_canonical, vocab_occ, etl_stats = clean_vocab(vocab_raw)
    qa_issues = build_qa_issues(qtypes, vocab_canonical, vocab_occ, etl_stats)
    books_catalog, book_sections, book_pages = build_books(vocab_canonical)
    grammar_points, grammar_links = build_grammar()
    exams_registry, enriched_exams, sqlite_exam_rows = build_mock_exams(vocab_canonical)

    # Attach mock exam links onto books_catalog cleanly
    exams_by_book: dict[str, list[dict]] = defaultdict(list)
    for ex_meta in exams_registry["exams"]:
        exams_by_book[ex_meta["book_id"]].append(ex_meta)
    for bk in books_catalog["books"]:
        bk["mock_exams"] = exams_by_book.get(bk["book_id"], [])
    books_catalog["summary"]["mock_exams_total"] = exams_registry["total_exams"]

    stage_counts = Counter(w["stage"] for w in vocab_canonical)
    qa_counts = Counter(w["qa_status"] for w in vocab_canonical)
    pos_counts = Counter(p for w in vocab_canonical for p in w["pos_canonical"])
    gram_tier_counts = Counter(g["source_tier"] for g in grammar_points)
    gram_cat_counts = Counter(g["major_category"] for g in grammar_points)

    meta = {
        "project": "中考英语基础资源数据库 (zhongkao-english-datahub)",
        "version": "2.4.0",
        "built_at": datetime.now(timezone.utc).isoformat(),
        "sources": {
            "question_types": {
                "origin": "佛山/广东 2025–2026 最新官方 120 分完整一套卷（精简自原 41 题型库并补齐官方缺口）",
                "raw_total": total_source_qtypes,
                "final_total": len(qtypes),
                "total_score": 120,
            },
            "books": {
                "origin": "data/books/registry.json（支持多出版社/多册次/模拟卷扩展注册）",
                "total_books": books_catalog["summary"]["total_books"],
                "available_books": books_catalog["summary"]["available_books"],
                "total_pages_indexed": books_catalog["summary"]["total_pages_indexed"],
                "total_sections_indexed": books_catalog["summary"]["total_sections_indexed"],
                "decoded_units_total": len(DECODED_UNITS),
                "mock_exams_total": exams_registry["total_exams"],
            },
            "grammar": {
                "origin": "义务教育英语课程标准（2022年版）附录4 + 外研社 2024 八年级上册 (8-A) 语法指南精提取",
                "total_points": len(grammar_points),
                "textbook_extracted": gram_tier_counts["textbook_extracted"],
                "textbook_crossref": gram_tier_counts["textbook_crossref"],
                "curriculum_standard": gram_tier_counts["curriculum_standard"],
                "textbook_links_total": len(grammar_links),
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
            "qtypes_total": len(qtypes),
            "qtypes_ls_count": sum(1 for q in qtypes if q["exam_part"] == "listening_speaking"),
            "qtypes_written_count": sum(1 for q in qtypes if q["exam_part"] == "written"),
            "books_total": books_catalog["summary"]["total_books"],
            "books_available": books_catalog["summary"]["available_books"],
            "books_total_pages": books_catalog["summary"]["total_pages_indexed"],
            "books_total_sections": books_catalog["summary"]["total_sections_indexed"],
            "books_decoded_units": len(DECODED_UNITS),
            "mock_exams_total": exams_registry["total_exams"],
            "grammar_total": len(grammar_points),
            "grammar_by_category": dict(gram_cat_counts),
            "grammar_by_tier": dict(gram_tier_counts),
            "etl_fixes": etl_stats,
        },
    }

    (DB_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "exam_blueprint.json").write_text(json.dumps(blueprint, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "question_types.json").write_text(json.dumps(qtypes, ensure_ascii=False, indent=2), encoding="utf-8")
    (DB_DIR / "books.json").write_text(json.dumps(books_catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    for du in DECODED_UNITS:
        (DB_DIR / "units" / f"{du['unit_id']}.json").write_text(
            json.dumps(du, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    (DB_DIR / "exams" / "registry.json").write_text(
        json.dumps(exams_registry, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    for ex in enriched_exams:
        (DB_DIR / "exams" / f"{ex['paper_id']}.json").write_text(
            json.dumps(ex, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    (DB_DIR / "grammar_points.json").write_text(json.dumps(grammar_points, ensure_ascii=False, indent=2), encoding="utf-8")
    write_grammar_csv(grammar_points, DB_DIR / "zhongkao_grammar_60_complete.csv")
    (DB_DIR / "vocab_canonical.json").write_text(
        json.dumps(vocab_canonical, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DB_DIR / "vocab_occurrences.json").write_text(
        json.dumps(vocab_occ, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DB_DIR / "qa_issues.json").write_text(json.dumps(qa_issues, ensure_ascii=False, indent=2), encoding="utf-8")

    build_sqlite(
        blueprint,
        qtypes,
        vocab_canonical,
        vocab_occ,
        qa_issues,
        books_catalog,
        book_sections,
        book_pages,
        grammar_points,
        grammar_links,
        DECODED_UNITS,
        sqlite_exam_rows,
    )
    print(
        f"ETL v2.4 complete! 10 qtypes (120 pts) | {books_catalog['summary']['available_books']}/{books_catalog['summary']['total_books']} books "
        f"({len(DECODED_UNITS)} decoded units, {exams_registry['total_exams']} mock exams) | {len(grammar_points)} grammar points "
        f"| {len(vocab_canonical)} canonical words."
    )


if __name__ == "__main__":
    main()
