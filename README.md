# 中考英语基础资源数据库 · 数据清洗与资产工作台

在线工作台：**https://yimwang1-bit.github.io/zhongkao-english-datahub/**

本仓库与原教学总控台（`zhongkao-english-hub`）**完全独立、数据互不干扰**，定位为面向后续工作流 / AI 引擎的**基础数据保底底座（Clean Master Data）**。

## 数据目录结构

```text
├── index.html                        # 独立数据清洗与核验工作台（GitHub Pages 入口）
├── styles.css / app.js               # 零构建静态前端
├── scripts/
│   └── build_db.py                   # 可复现 Python ETL 清洗与建库流水线
├── data/db/
│   ├── meta.json                     # 数据集版本、清洗前后统计与健康度指标
│   ├── exam_blueprint.json           # 广东/佛山中考 120 分试卷结构蓝图（9 个标准槽位）
│   ├── question_types.json           # 双检后的 16 个中考候选/核心题型与缺口占位
│   ├── vocab_canonical.json          # 1,873 条唯一主键规范词表（1 词 1 word_id）
│   ├── vocab_occurrences.json        # 2,674 条原始 Excel 溯源明细（外键关联 word_id）
│   ├── qa_issues.json                # 9 类数据质检与清洗规则索引
│   └── zhongkao_resources.sqlite     # 关系型 SQLite 数据库（含 3 张二期真题扩展预留表）
├── schema/
│   ├── vocab-canonical.schema.json   # 词条规范契约
│   ├── question-type.schema.json     # 题型双检规范契约
│   └── exam-paper.schema.json        # 二期历年真题接入接口契约
└── assets/question-types/            # 独立拷贝的 12 份中考相关题型样图（.webp）
```

## SQLite 表结构（供工作流/引擎直连）

- **一期实表**：`exam_blueprint_slots`、`question_types`、`vocab_canonical`、`vocab_occurrences`、`qa_rules`
- **二期预留表（待灌入历年真题卷后自动关联）**：`exam_papers`、`exam_items`、`item_vocab_links`
