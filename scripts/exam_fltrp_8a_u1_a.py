"""
FLTRP 2024 8-A Unit 1 Complete 120-Point Zhongkao-Format Mock Exam (Paper A).
- 表：2025–2026 佛山中考听说 (30分) + 广东统一笔试 (90分) = 120 分完整一套卷（10大题型）
- 里：外研社 8-A Unit 1 "This is me" + 语法库 #47 现在完成时 (1) 及滚动语法 + 规范词库 Unit 1 50词
- 热点：2025 粤港澳十五运会 + 《哪吒之魔童闹海》热映 + AI 滤镜与容貌自信 + 国产人形机器人半马突破
"""

from __future__ import annotations

EXAM_FLTRP_8A_U1_A: dict = {
    "schema_version": "1.0.0",
    "paper_id": "fltrp-8a-u1-mock-a",
    "book_id": "fltrp-8a",
    "unit_id": "fltrp-8a-u1",
    "unit_label": "8-A Unit 1",
    "paper_code": "A卷 · 同步达标卷",
    "title": "八年级上册 Unit 1 中考全卷仿真模拟卷（A卷）",
    "subtitle": "主题：打破“不可能”，做真实的自己 · From \"Impossible\" to \"I'm Possible\"",
    "region_standard": "2025–2026 佛山听说 (30分) + 广东笔试 (90分) = 120分",
    "difficulty_label": "同步达标 · 中考仿真（难度系数 0.75）",
    "difficulty_index": 0.75,
    "duration_minutes": 110,
    "total_score": 120,
    "created_at": "2026-12-04",
    "cover_image": "./assets/exams/fltrp-8a-u1-mock-a/track_runner.webp",
    "hot_topics": [
        "2025 粤港澳十五运会（大湾区主场）",
        "国漫《哪吒之魔童闹海》打破偏见",
        "AI 美颜滤镜与青少年容貌自信",
        "国产人形机器人半程马拉松从零突破",
    ],
    "parts": {
        # ==================== PART I: 佛山市中考英语听说考试 (30分) ====================
        "listening_speaking": {
            "part_id": "part_1_fs_ls",
            "title": "Part I · 佛山市中考英语听说考试（人机对话，共 30 分）",
            "score": 30,
            "tts_note": "支持网页内置英式英语 TTS 实时朗读（可切换 0.8x 慢速 / 0.95x 中考标准 / 1.1x 加速，并可开启“模拟机考播2遍”）。",
            "sections": [
                # ---------- 听说一：模仿朗读 (6分) ----------
                {
                    "section_id": "ls_01_imitation",
                    "question_type_id": "zk_ls_imitation",
                    "blueprint_slot_id": "zk_01_imitation",
                    "section_no": "听说一",
                    "title": "模仿朗读（共 6 分）",
                    "score": 6,
                    "audio_meta": "听示范 1 遍 · 准备 50 秒 · 朗读 50 秒",
                    "instruction": "听以下短文一遍，给你 50 秒的时间准备，然后模仿朗读。注意 Unit 1 语音重点 /m/、/n/、/ŋ/ 的饱满发音及意群停顿。",
                    "figure": "./assets/exams/fltrp-8a-u1-mock-a/track_runner.webp",
                    "figure_caption": "2025 粤港澳十五运会 · 青春志愿者与大湾区赛道",
                    "tts_track_id": "track_ls_01",
                    "tts_repeat_default": 1,
                    "tts_lines": [
                        {"speaker": "Narrator", "role": "female", "text": "The fifteenth National Games has brought bright energy to the Greater Bay Area."},
                        {"speaker": "Narrator", "role": "female", "text": "Thousands of young volunteers from Guangdong, Hong Kong and Macao have already prepared for this big event."},
                        {"speaker": "Narrator", "role": "female", "text": "When we watch excellent athletes run on the track, we learn an important lesson from them."},
                        {"speaker": "Narrator", "role": "female", "text": "Doubts and fears may come, yet nothing is truly impossible as long as we try and stick to our dreams."},
                        {"speaker": "Narrator", "role": "female", "text": "Every young student can be a bright star in their own way."},
                    ],
                    "passage_display": (
                        "The fifteenth National Games / has brought bright energy / to the Greater Bay Area. "
                        "Thousands of young volunteers / from Guangdong, Hong Kong and Macao / have already prepared for this big event. "
                        "When we watch excellent athletes / run on the track, / we learn an important lesson from them. "
                        "Doubts and fears may come, / yet nothing is truly impossible / as long as we try and stick to our dreams. "
                        "Every young student / can be a bright star / in their own way."
                    ),
                    "passage_zh": (
                        "第十五届全国运动会为粤港澳大湾区带来了充满生气的活力。"
                        "来自广东、香港和澳门的数千名青年志愿者已经为这场盛会做好了准备。"
                        "当我们看着卓越的运动员在赛道上奔跑时，我们从他们身上学到了重要的一课。"
                        "疑虑和恐惧或许会到来，但只要我们敢于尝试并坚持梦想，没有什么事情是真正不可能的。"
                        "每一位年轻学子都能以自己的方式成为一颗闪亮的星。"
                    ),
                    "phonetics_focus": [
                        {"ipa": "/m/", "words": "from · them · dreams", "tip": "双唇紧闭发鼻音，避免漏掉词尾 /m/"},
                        {"ipa": "/n/", "words": "run · lesson · own", "tip": "舌尖抵上齿龈，清晰收尾"},
                        {"ipa": "/ŋ/", "words": "young · Hong Kong · bring(brought)", "tip": "后鼻音饱满，注意 young 与 run 的区分"},
                    ],
                    "rubric": [
                        {"label": "准确度（3分）", "detail": "元音饱满、单词重音正确（volunteers, athletes, impossible），复数 -s 与过去分词 -ed 尾音清晰。"},
                        {"label": "流畅度（2分）", "detail": "按斜杠 / 意群自然停顿，不回读、不卡顿。"},
                        {"label": "语调与情感（1分）", "detail": "并列列举 Guangdong, Hong Kong (↗) and Macao (↘) 语调自然，体现青春昂扬语气。"},
                    ],
                },
                # ---------- 听说二：信息获取 (15分 = 听选9分 + 回答6分) ----------
                {
                    "section_id": "ls_02_info_get",
                    "question_type_id": "zk_ls_info_get",
                    "blueprint_slot_id": "zk_02_info_get",
                    "section_no": "听说二",
                    "title": "信息获取（共 15 分：第一节听选 9 分 + 第二节回答 6 分）",
                    "score": 15,
                    "audio_meta": "每段录音播放 2 遍 · 口头作答",
                    "instruction": "本大题分两节：第一节听选信息（3 段对话共 6 问，每问 1.5 分，共 9 分）；第二节回答问题（1 段独白共 4 问，每问 1.5 分，共 6 分）。",
                    "part_a_dialogues": [
                        {
                            "dialogue_id": "dlg_1",
                            "title": "第一段对话（回答第 1–2 题）· 校园“画一朵红玫瑰”自画像社团",
                            "tts_track_id": "track_ls_dlg1",
                            "tts_repeat_default": 2,
                            "tts_lines": [
                                {"speaker": "Boy", "role": "male", "text": "Hi, Mei! What are you painting for the school art show?"},
                                {"speaker": "Girl", "role": "female", "text": "I'm painting a picture of myself! Look, I turned the small birthmark near my eye into a bright red strawberry."},
                                {"speaker": "Boy", "role": "male", "text": "Wow, that's so creative! Aren't you shy about it anymore?"},
                                {"speaker": "Girl", "role": "female", "text": "Not at all. I have already learnt to love my differences. I'm truly satisfied with this picture."},
                                {"speaker": "Boy", "role": "male", "text": "That's wonderful! When does the art show open?"},
                                {"speaker": "Girl", "role": "female", "text": "It opens this Friday afternoon in the school hall."},
                            ],
                            "questions": [
                                {
                                    "num": 1,
                                    "stem": "What did Mei turn her small birthmark into in her painting?",
                                    "options": ["A bright red rose", "A bright red strawberry", "A blue bird"],
                                    "answer": "A bright red strawberry",
                                    "analysis": "细节抓取：女生原话 'I turned the small birthmark near my eye into a bright red strawberry.' 注意排除受课文标题干扰的选项 A red rose。",
                                    "vocab_tags": ["birthmark", "paint", "bright", "strawberry"],
                                    "grammar_id": None,
                                },
                                {
                                    "num": 2,
                                    "stem": "When does the school art show open?",
                                    "options": ["This Thursday afternoon", "This Friday morning", "This Friday afternoon"],
                                    "answer": "This Friday afternoon",
                                    "analysis": "时间细节：女生明确回答 'It opens this Friday afternoon in the school hall.' 注意听清 afternoon 与 morning 的区分。",
                                    "vocab_tags": ["satisfied", "difference", "already"],
                                    "grammar_id": "gram_47_tense_present_perfect",
                                },
                            ],
                        },
                        {
                            "dialogue_id": "dlg_2",
                            "title": "第二段对话（回答第 3–4 题）· 热议国漫电影《哪吒之魔童闹海》",
                            "tts_track_id": "track_ls_dlg2",
                            "tts_repeat_default": 2,
                            "tts_lines": [
                                {"speaker": "Girl", "role": "female", "text": "Have you watched the cartoon film Ne Zha 2 yet, Tom?"},
                                {"speaker": "Boy", "role": "male", "text": "Yes! I went to the cinema with my cousin last Saturday. Although the cinema was very crowded, we truly enjoyed it."},
                                {"speaker": "Girl", "role": "female", "text": "Which character did you like best on the silver screen?"},
                                {"speaker": "Boy", "role": "male", "text": "Ne Zha, of course! He never lets other people's doubts hold him back. And the voice actress did an excellent job too."},
                                {"speaker": "Girl", "role": "female", "text": "I haven't seen it yet. I'll book tickets for this Sunday!"},
                            ],
                            "questions": [
                                {
                                    "num": 3,
                                    "stem": "Who did Tom go to the cinema with last Saturday?",
                                    "options": ["His brother", "His cousin", "His classmate"],
                                    "answer": "His cousin",
                                    "analysis": "人物细节：男生说 'I went to the cinema with my cousin last Saturday.' 同步复现 Unit 1 `although` 与 `crowded`。",
                                    "vocab_tags": ["yet", "although", "crowded"],
                                    "grammar_id": "gram_47_tense_present_perfect",
                                },
                                {
                                    "num": 4,
                                    "stem": "Why does Tom like the character Ne Zha best?",
                                    "options": [
                                        "Because he is very tall and wise",
                                        "Because he never lets others' doubts hold him back",
                                        "Because he is a British wizard",
                                    ],
                                    "answer": "Because he never lets others' doubts hold him back",
                                    "analysis": "原因细节：原文 'He never lets other people's doubts hold him back.' 直接呼应 Unit 1 官方注释 #7 `hold... back`。",
                                    "vocab_tags": ["character", "the silver screen", "doubt", "actress", "excellent"],
                                    "grammar_id": None,
                                },
                            ],
                        },
                        {
                            "dialogue_id": "dlg_3",
                            "title": "第三段对话（回答第 5–6 题）· 备战校运会百米赛跑",
                            "tts_track_id": "track_ls_dlg3",
                            "tts_repeat_default": 2,
                            "tts_lines": [
                                {"speaker": "Girl", "role": "female", "text": "You look tired, Jack. Have you just finished running practice?"},
                                {"speaker": "Boy", "role": "male", "text": "Yes. I used to worry about my height because I'm shorter than most runners in my class."},
                                {"speaker": "Girl", "role": "female", "text": "Height isn't everything! Think about the great Chinese athlete Su Bingtian."},
                                {"speaker": "Boy", "role": "male", "text": "Right! Instead of worrying, I started training with our PE teacher. I have already cut half a second off my 100-metre time!"},
                                {"speaker": "Girl", "role": "female", "text": "Half a second? That's amazing! Keep going!"},
                            ],
                            "questions": [
                                {
                                    "num": 5,
                                    "stem": "What did Jack use to worry about?",
                                    "options": ["His height", "His voice", "His grades"],
                                    "answer": "His height",
                                    "analysis": "细节抓取：Jack 说 'I used to worry about my height because I'm shorter than most runners...' 考查 Unit 1 词汇 `height`。",
                                    "vocab_tags": ["height", "athlete"],
                                    "grammar_id": None,
                                },
                                {
                                    "num": 6,
                                    "stem": "How much time has Jack already cut off his 100-metre record?",
                                    "options": ["Two seconds", "One second", "Half a second"],
                                    "answer": "Half a second",
                                    "analysis": "数字细节：原文 'I have already cut half a second off my 100-metre time!' 呼应 Unit 1 词汇 `already / second / instead`。",
                                    "vocab_tags": ["instead", "already", "second"],
                                    "grammar_id": "gram_47_tense_present_perfect",
                                },
                            ],
                        },
                    ],
                    "part_b_monologue": {
                        "title": "第二节 回答问题（4 × 1.5 = 6 分）· “无滤镜自信周”校园广播",
                        "lead": "听下面一段独白，录音播放两遍。请根据所听内容口头回答第 7–10 四个问题。",
                        "tts_track_id": "track_ls_mono1",
                        "tts_repeat_default": 2,
                        "tts_lines": [
                            {"speaker": "Announcer", "role": "female", "text": "Good morning, everyone! Welcome to Sunshine Middle School Radio."},
                            {"speaker": "Announcer", "role": "female", "text": "Next week, our school will hold a five-day 'No-Filter Confidence Week' in the Student Activity Centre."},
                            {"speaker": "Announcer", "role": "female", "text": "Many teenagers spend too much time looking in the bathroom mirror or using beauty filters to cover small marks on their faces."},
                            {"speaker": "Announcer", "role": "female", "text": "During this week, students will share real, unedited photos and talk about their best inner qualities, such as kindness and courage."},
                            {"speaker": "Announcer", "role": "female", "text": "So far, over two hundred students have already signed up for the event."},
                            {"speaker": "Announcer", "role": "female", "text": "Last year's speakers said they felt much brighter and more confident after joining. Come and celebrate your true self!"},
                        ],
                        "questions": [
                            {
                                "num": 7,
                                "stem": "Where will the 'No-Filter Confidence Week' be held?",
                                "answer": "In the Student Activity Centre. / It will be held in the Student Activity Centre.",
                                "scoring_tip": "Where 提问必带介词 In（漏介词扣 0.5 分）。",
                                "vocab_tags": ["bathroom", "cover"],
                                "grammar_id": "gram_22_prepositions",
                            },
                            {
                                "num": 8,
                                "stem": "How long will the activity last?",
                                "answer": "Five days. / For five days. / It will last for five days.",
                                "scoring_tip": "数字抓取：a five-day 'No-Filter Confidence Week' → Five days。",
                                "vocab_tags": ["difference"],
                                "grammar_id": None,
                            },
                            {
                                "num": 9,
                                "stem": "How many students have already signed up for the event so far?",
                                "answer": "Over two hundred students. / More than 200 students.",
                                "scoring_tip": "不可遗漏 over / more than，注意 hundred 不加 s。",
                                "vocab_tags": ["already", "quality"],
                                "grammar_id": "gram_47_tense_present_perfect",
                            },
                            {
                                "num": 10,
                                "stem": "How did last year's speakers feel after joining the activity?",
                                "answer": "They felt much brighter and more confident.",
                                "scoring_tip": "形容词比较级准确：brighter and more confident（注意过去时 felt）。",
                                "vocab_tags": ["bright"],
                                "grammar_id": "gram_11_adjective_comparative_superlative",
                            },
                        ],
                    },
                },
                # ---------- 听说三：信息转述及询问 (9分 = 转述6分 + 询问3分) ----------
                {
                    "section_id": "ls_03_retell_ask",
                    "question_type_id": "zk_ls_retell_ask",
                    "blueprint_slot_id": "zk_03_retell_ask",
                    "section_no": "听说三",
                    "title": "信息转述及询问（共 9 分：第一节转述 6 分 + 第二节询问 3 分）",
                    "score": 9,
                    "audio_meta": "录音播放 2 遍 · 转述准备 50 秒 · 录音 50 秒",
                    "instruction": "第一节信息转述（6分）：听一段关于佛山初二学生 Chen Hao 备战百米跑突破自我的独白，结合思维导图转述。第二节询问信息（3分）：根据中文提示向 Chen Hao 提出 2 个英文问题。",
                    "tts_track_id": "track_ls_retell",
                    "tts_repeat_default": 2,
                    "tts_lines": [
                        {"speaker": "Chen Hao", "role": "male", "text": "Hello! I'm Chen Hao, a Grade 8 student in Foshan."},
                        {"speaker": "Chen Hao", "role": "male", "text": "Two years ago, I hated PE running tests because I always came last. Running in front of crowded stands felt like a disaster to me."},
                        {"speaker": "Chen Hao", "role": "male", "text": "Last term, I read the story of Su Bingtian and decided to start from zero. Instead of running blindly, I asked my coach for a scientific training plan."},
                        {"speaker": "Chen Hao", "role": "male", "text": "Every Tuesday and Thursday afternoon, I practised for forty minutes and fought my fears."},
                        {"speaker": "Chen Hao", "role": "male", "text": "Last week, I clocked thirteen point two seconds in the school sports meet and won third place!"},
                        {"speaker": "Chen Hao", "role": "male", "text": "Now I have truly learnt that nothing is impossible as long as you stick to it."},
                    ],
                    "mindmap": {
                        "root": "Chen Hao's Running Story",
                        "branches": [
                            {"title": "1. Problem (2 years ago)", "items": ["• Hated PE running tests", "• Came last / felt like a disaster"]},
                            {"title": "2. Action (Last term)", "items": ["• Read Su Bingtian's story, started from zero", "• Used a scientific plan (Tue & Thu, 40 min)"]},
                            {"title": "3. Result & Lesson", "items": ["• Clocked 13.2 seconds, won 3rd place", "• Nothing is impossible if you stick to it"]},
                        ],
                    },
                    "retell_starter": "You can begin like this: Two years ago, Chen Hao hated PE running tests because...",
                    "model_retell": (
                        "Two years ago, Chen Hao hated PE running tests because he always came last. "
                        "Running in front of crowded stands felt like a disaster to him. "
                        "Last term, he read Su Bingtian's story and decided to start from zero. "
                        "Instead of running blindly, he followed a scientific training plan and practised for forty minutes every Tuesday and Thursday afternoon. "
                        "Last week, he clocked 13.2 seconds in the school sports meet and won third place. "
                        "Now he has truly learnt that nothing is impossible as long as he sticks to it."
                    ),
                    "ask_prompts": [
                        {
                            "num": 11,
                            "cn": "你想知道他在训练过程中有没有想过放弃，你问 Chen Hao：",
                            "answers": [
                                "Have you ever thought about giving up during your training?",
                                "Did you ever want to give up during your training?",
                            ],
                            "scoring_tip": "1.5 分：优先用本单元核心语法现在完成时 Have you ever + p.p.，语序和助动词无误即满分。",
                            "grammar_id": "gram_47_tense_present_perfect",
                        },
                        {
                            "num": 12,
                            "cn": "你想知道他在比赛前是如何克服紧张和恐惧的，你问 Chen Hao：",
                            "answers": [
                                "How did you fight your fears before the race?",
                                "How do you overcome nervousness and fears before a race?",
                            ],
                            "scoring_tip": "1.5 分：疑问词 How + 助动词 did/do + 动词原形，复现 Unit 1 `fight your fears` 表达极佳。",
                            "grammar_id": "gram_43_tense_simple_past",
                        },
                    ],
                },
            ],
        },
        # ==================== PART II: 广东省中考英语统一笔试 (90分) ====================
        "written": {
            "part_id": "part_2_gd_written",
            "title": "Part II · 广东省中考英语统一笔试（共 90 分，建议用时 90 分钟）",
            "score": 90,
            "sections": [
                # ---------- 笔试一：语法选择 (10×1=10分) ----------
                {
                    "section_id": "w_01_grammar_cloze",
                    "question_type_id": "w_read_grammar_cloze",
                    "blueprint_slot_id": "zk_04_grammar_cloze",
                    "section_no": "一",
                    "title": "语法选择（本大题共 10 小题，每小题 1 分，共 10 分）",
                    "score": 10,
                    "instruction": "请通读下面短文，掌握其大意，根据语法和上下文连贯的要求，从每小题所给的三个选项中选出一个最佳答案。",
                    "topic_badge": "热点 · AI 美颜滤镜与容貌自信",
                    "passage_title": "Saying Goodbye to Beauty Filters",
                    "passage_paragraphs": [
                        (
                            "I suppose many teenagers have something they dislike about their looks. For me, it was ___1___ bright red birthmark on my cheek. "
                            "In crowded places, ___2___ so many eyes around me, I always felt nervous. Whenever my friends took group photos, I tried to use heavy beauty filters (滤镜) on my phone instead of ___3___ my real face. "
                            "Sometimes I even felt angry with ___4___ in front of the bathroom mirror."
                        ),
                        (
                            "Everything began to change this term. One morning, I walked ___5___ into the classroom because I was late, and I forgot to cover my cheek with my hair. "
                            "A new classmate named Lin Yue sat right beside me. ___6___ I felt shy at first, she gave me a warm smile and said, \"Your birthmark looks like a cute little cherry!\" "
                            "Since that day, I ___7___ to accept my differences. Last Friday, our school held a 'Real Smile' photo show, and my unfiltered photo ___8___ the 'Brightest Smile' prize!"
                        ),
                        (
                            "I haven't used any beauty filters ___9___ this month, and I feel lighter and happier than before. "
                            "___10___ you ever tried looking at your own 'imperfections' in a kinder way? Remember: everyone has something special."
                        ),
                    ],
                    "questions": [
                        {
                            "num": 1,
                            "options": {"A": "a", "B": "an", "C": "the"},
                            "answer": "A",
                            "grammar_id": "gram_24_articles",
                            "grammar_label": "#24 冠词",
                            "unit_note": None,
                            "vocab_tags": ["suppose", "bright", "birthmark"],
                            "explanation": "泛指“一块鲜红的胎记”，bright 以辅音音素 /b/ 开头，用不定冠词 a。",
                        },
                        {
                            "num": 2,
                            "options": {"A": "for", "B": "with", "C": "of"},
                            "answer": "B",
                            "grammar_id": "gram_22_prepositions",
                            "grammar_label": "#22 介词",
                            "unit_note": "8-A Unit 1 官方注释 #2 (p.105)",
                            "vocab_tags": ["crowded"],
                            "explanation": "原书重现：`with + 名词 + 介词短语` 表原因/伴随（With so many eyes around me，因为周围有这么多人注视着我）。",
                        },
                        {
                            "num": 3,
                            "options": {"A": "show", "B": "to show", "C": "showing"},
                            "answer": "C",
                            "grammar_id": "gram_54_nonfinite_verb_ing",
                            "grammar_label": "#54 动词-ing形式",
                            "unit_note": "8-A Unit 1 官方注释 #4 (p.105)",
                            "vocab_tags": ["instead"],
                            "explanation": "固定搭配 `instead of + doing`（而不是做某事），介词 of 后必须接动名词 showing。",
                        },
                        {
                            "num": 4,
                            "options": {"A": "me", "B": "mine", "C": "myself"},
                            "answer": "C",
                            "grammar_id": "gram_16_reflexive_pronouns",
                            "grammar_label": "#16 反身代词",
                            "unit_note": None,
                            "vocab_tags": ["bathroom"],
                            "explanation": "主语是 I，宾语指代主语本人“对自己生气”，需用反身代词 myself。",
                        },
                        {
                            "num": 5,
                            "options": {"A": "quick", "B": "quickly", "C": "quicker"},
                            "answer": "B",
                            "grammar_id": "gram_12_adverb_basic_forms",
                            "grammar_label": "#12 副词基本形式",
                            "unit_note": None,
                            "vocab_tags": ["quickly", "cover"],
                            "explanation": "修饰动词 walked（快速走进教室），必须使用副词 quickly。",
                        },
                        {
                            "num": 6,
                            "options": {"A": "Although", "B": "Because", "C": "Unless"},
                            "answer": "A",
                            "grammar_id": "gram_23_conjunctions",
                            "grammar_label": "#23 连词",
                            "unit_note": "8-A Unit 1 官方注释 #3 (p.105)",
                            "vocab_tags": ["although"],
                            "explanation": "前后句为转折让步关系“虽然我起初很害羞，但她给了我温暖的微笑”，选 Although（且后句无 but）。",
                        },
                        {
                            "num": 7,
                            "options": {"A": "learn", "B": "learnt", "C": "have learnt"},
                            "answer": "C",
                            "grammar_id": "gram_47_tense_present_perfect",
                            "grammar_label": "#47 现在完成时",
                            "unit_note": "8-A Unit 1 核心语法 (p.7–8)",
                            "vocab_tags": ["difference"],
                            "explanation": "句首有明确现在完成时标志 `Since that day`（自从那天起），强调从过去持续到现在的改变，锁定 `have learnt`。",
                        },
                        {
                            "num": 8,
                            "options": {"A": "won", "B": "has won", "C": "wins"},
                            "answer": "A",
                            "grammar_id": "gram_43_tense_simple_past",
                            "grammar_label": "#43 一般过去时",
                            "unit_note": "语法库 #47 易错红线：具体过去时间点退回一般过去时",
                            "vocab_tags": ["bright"],
                            "explanation": "广东中考高频辨析陷阱！句首有具体过去时间 `Last Friday`，绝不能用现在完成时，必须用一般过去时 won。",
                        },
                        {
                            "num": 9,
                            "options": {"A": "already", "B": "yet", "C": "never"},
                            "answer": "B",
                            "grammar_id": "gram_47_tense_present_perfect",
                            "grammar_label": "#47 现在完成时",
                            "unit_note": "8-A Unit 1 核心语法：yet 用于否定句句末",
                            "vocab_tags": ["yet"],
                            "explanation": "现在完成时否定句 `haven't used ...` 句末表示“还（没）”，选 yet（already 多用于肯定句；never 本身表否定不可与 haven't 叠加）。",
                        },
                        {
                            "num": 10,
                            "options": {"A": "Do", "B": "Did", "C": "Have"},
                            "answer": "C",
                            "grammar_id": "gram_47_tense_present_perfect",
                            "grammar_label": "#47 现在完成时",
                            "unit_note": "8-A Unit 1 核心语法：Have you ever + p.p.?",
                            "vocab_tags": [],
                            "explanation": "句中有过去分词 tried 和现在完成时标志词 ever（曾经），一般疑问句句首用助动词 Have。",
                        },
                    ],
                },
                # ---------- 笔试二：完形填空 (10×1=10分) ----------
                {
                    "section_id": "w_02_semantic_cloze",
                    "question_type_id": "w_read_semantic_cloze",
                    "blueprint_slot_id": "zk_05_semantic_cloze",
                    "section_no": "二",
                    "title": "完形填空（本大题共 10 小题，每小题 1 分，共 10 分）",
                    "score": 10,
                    "instruction": "请通读下面短文，掌握其大意，然后在每小题所给的四个选项中选出一个最佳答案。",
                    "topic_badge": "热点 · 国产人形机器人半程马拉松",
                    "figure": "./assets/exams/fltrp-8a-u1-mock-a/robot_run.webp",
                    "figure_caption": "2025 青年科研团队与人形机器人并肩奔跑",
                    "passage_title": "From Zero to the Finish Line",
                    "passage_paragraphs": [
                        (
                            "In 2025, a humanoid robot (人形机器人) half-marathon in China caught the eyes of the world. "
                            "At first, many people thought it was ___11___ for a two-legged robot to run 21 kilometres on a real road. "
                            "Lin Tao, a young engineer, joined a university team to take on this challenge. They had no ready model to copy, so they had to start from ___12___."
                        ),
                        (
                            "Their biggest problem was balance. Unlike human runners, the robot needed a smart \"___13___\" to decide how fast to move on hills and turns. "
                            "During an early outdoor test on a rainy morning, the robot slipped and fell hard. Parts broke everywhere. To the tired team, it felt just like a ___14___. "
                            "Soon, ___15___ and fears began to hold some teammates back. Someone even asked if they should stop."
                        ),
                        (
                            "Changing the robot's leg design only three weeks before race day was very ___16___, yet Lin Tao stayed calm. "
                            "\"Let's solve this in a ___17___ way,\" he told his team. They filmed every step, checked the data carefully, and rebuilt the feet. "
                            "Day and night, they ___18___ their plan and tested the robot more than 200 times."
                        ),
                        (
                            "On race morning, thousands of people cheered along the road. Step by step, the robot kept going and finally crossed the finish line. The young team ___19___! "
                            "Lin Tao smiled and said, \"We have already learnt that nothing is impossible if we ___20___ believe in ourselves and never give up.\""
                        ),
                    ],
                    "questions": [
                        {
                            "num": 11,
                            "options": {"A": "impossible", "B": "easy", "C": "crowded", "D": "bright"},
                            "answer": "A",
                            "vocab_tags": ["impossible"],
                            "explanation": "语境逻辑：后文强调挑战巨大、无现成模板且末段呼应 nothing is impossible，此处意为“起初很多人认为让双足机器人跑完 21 公里是不可能的”，选 impossible。",
                        },
                        {
                            "num": 12,
                            "options": {"A": "height", "B": "zero", "C": "row", "D": "second"},
                            "answer": "B",
                            "vocab_tags": ["zero"],
                            "explanation": "原书短语复现：前句提示 'no ready model to copy'（没有现成模板可抄），故必须 `start from zero`（从零开始），呼应 Unit 1 苏炳添课文。",
                        },
                        {
                            "num": 13,
                            "options": {"A": "bathroom", "B": "screen", "C": "brain", "D": "mirror"},
                            "answer": "C",
                            "vocab_tags": ["brain"],
                            "explanation": "词义与功能线索：后文 'to decide how fast to move'（决定速度）说明需要一颗聪明的“大脑”（brain）进行控制决策。",
                        },
                        {
                            "num": 14,
                            "options": {"A": "disaster", "B": "value", "C": "literature", "D": "quality"},
                            "answer": "A",
                            "vocab_tags": ["disaster"],
                            "explanation": "原书注释 #1 重现：前文机器人重摔、零件碎裂，对疲惫团队而言 `felt just like a disaster`（感觉就像一场灾难）。",
                        },
                        {
                            "num": 15,
                            "options": {"A": "roses", "B": "strawberries", "C": "wizards", "D": "doubts"},
                            "answer": "D",
                            "vocab_tags": ["doubt", "fear"],
                            "explanation": "原书注释 #7 原汁原味复现：`doubts and fears ... hold ... back`（疑虑与恐惧开始阻碍团队前进）。",
                        },
                        {
                            "num": 16,
                            "options": {"A": "British", "B": "silver", "C": "risky", "D": "satisfied"},
                            "answer": "C",
                            "vocab_tags": ["risky"],
                            "explanation": "逻辑线索：赛前仅三周更改腿部设计风险极大（risky），与后文 `yet Lin Tao stayed calm` 构成转折。",
                        },
                        {
                            "num": 17,
                            "options": {"A": "scientific", "B": "lazy", "C": "secret", "D": "strange"},
                            "answer": "A",
                            "vocab_tags": ["scientific"],
                            "explanation": "下文复现：后句 'filmed every step, checked the data carefully'（拍摄每一步、核查数据）明确对应 `in a scientific way`（用科学的方法）。",
                        },
                        {
                            "num": 18,
                            "options": {"A": "looked away", "B": "stuck to", "C": "put off", "D": "gave up"},
                            "answer": "B",
                            "vocab_tags": ["stick to"],
                            "explanation": "原书注释 #10 重现：日夜测试 200 多次，说明他们“坚持”了计划，用 `stick to` 的过去式 `stuck to`。",
                        },
                        {
                            "num": 19,
                            "options": {"A": "hated", "B": "covered", "C": "painted", "D": "succeeded"},
                            "answer": "D",
                            "vocab_tags": ["succeed"],
                            "explanation": "因果线索：机器人冲过终点线，年轻团队终于“成功了”（succeeded）。",
                        },
                        {
                            "num": 20,
                            "options": {"A": "truly", "B": "nearly", "C": "quietly", "D": "angrily"},
                            "answer": "A",
                            "vocab_tags": ["truly", "already", "nothing"],
                            "explanation": "语义升华：只要我们“真正地”（truly）相信自己、永不放弃，没有什么不可能。",
                        },
                    ],
                },
                # ---------- 笔试三 A 篇：阅读理解 应用文图表 (5×2=10分) ----------
                {
                    "section_id": "w_03_reading_a",
                    "question_type_id": "w_read_comprehension",
                    "blueprint_slot_id": "zk_06_reading_ab",
                    "section_no": "三 · A",
                    "title": "阅读理解 · A 篇（本节共 5 小题，每小题 2 分，共 10 分）",
                    "score": 10,
                    "instruction": "阅读下面校园活动海报，从每小题所给的四个选项中选出最佳答案。",
                    "topic_badge": "应用文图表 · 校园自我成长主题周",
                    "figure": "./assets/exams/fltrp-8a-u1-mock-a/poster_week.webp",
                    "figure_caption": "Sunshine Middle School · \"Discover Your True Self\" Growth Week 活动海报",
                    "poster": {
                        "heading": "Sunshine Middle School · \"Discover Your True Self\" Growth Week",
                        "date_place": "Oct. 20 – Oct. 24 · Free for all Grade 7–9 students! Sign up on the school app before Oct. 17.",
                        "cards": [
                            {
                                "name": "1. Paint Your Own \"Red Rose\"",
                                "time": "Monday 16:00 – 17:30",
                                "place": "Art Room 203",
                                "seats": "30 students max",
                                "detail": "Bring a photo of yourself and turn what makes you different into bright art! All brushes and paint are free.",
                            },
                            {
                                "name": "2. Classic Characters & Inner Values",
                                "time": "Tuesday 16:30 – 17:45",
                                "place": "School Library 2F",
                                "seats": "45 students max",
                                "detail": "Explore famous works of literature like The Wonderful Wizard of Oz and The Blue Bird. Discuss what wise qualities the characters find in themselves.",
                            },
                            {
                                "name": "3. Sprint Beyond Your Limits",
                                "time": "Wednesday 16:00 – 17:30",
                                "place": "West Playground Track",
                                "seats": "40 students max",
                                "detail": "Inspired by Su Bingtian & the 15th National Games! Learn scientific warm-ups and starting skills from PE Coach Wu. Sports shoes required.",
                            },
                            {
                                "name": "4. Speak with Confidence",
                                "time": "Friday 15:30 – 17:00",
                                "place": "Main Hall (Front 5 Rows)",
                                "seats": "60 students max",
                                "detail": "Give a 2-minute English speech on 'This is me'. Every speaker gets a bright badge and feedback from our British foreign teacher, Mr. Green.",
                            },
                        ],
                        "footer_note": "Questions? Call Ms. Chen at 0757-8234-5610 or email growthweek@sunshineschool.edu.cn.",
                    },
                    "questions": [
                        {
                            "num": 21,
                            "stem": "When should students sign up for the Growth Week activities?",
                            "options": {"A": "Before October 17.", "B": "On October 20.", "C": "On October 24.", "D": "Every Monday afternoon."},
                            "answer": "A",
                            "vocab_tags": [],
                            "explanation": "细节检索：海报副标题明确写明 'Sign up on the school app before Oct. 17.'，故选 A。",
                        },
                        {
                            "num": 22,
                            "stem": "Where should Anna go if she wants to discuss The Wonderful Wizard of Oz?",
                            "options": {"A": "Art Room 203.", "B": "School Library 2F.", "C": "West Playground Track.", "D": "Main Hall."},
                            "answer": "B",
                            "vocab_tags": ["literature", "character", "wizard", "value", "wise", "quality"],
                            "explanation": "图表定位：工作坊 2 明确提及 The Wonderful Wizard of Oz，地点为 School Library 2F，故选 B。",
                        },
                        {
                            "num": 23,
                            "stem": "What do students need to wear for 'Sprint Beyond Your Limits'?",
                            "options": {"A": "A bright badge.", "B": "Red T-shirts.", "C": "Sports shoes.", "D": "School uniforms only."},
                            "answer": "C",
                            "vocab_tags": ["scientific"],
                            "explanation": "细节定位：工作坊 3 末尾注明 'Sports shoes required.'，故选 C。",
                        },
                        {
                            "num": 24,
                            "stem": "Who will give feedback to speakers on Friday afternoon?",
                            "options": {"A": "Ms. Chen.", "B": "Coach Wu.", "C": "A student athlete.", "D": "Mr. Green."},
                            "answer": "D",
                            "vocab_tags": ["British", "row", "bright"],
                            "explanation": "人物检索：工作坊 4（Friday）明确指出 'feedback from our British foreign teacher, Mr. Green'，故选 D。",
                        },
                        {
                            "num": 25,
                            "stem": "Which of the following is TRUE according to the poster?",
                            "options": {
                                "A": "Students have to pay 20 yuan for the paint.",
                                "B": "Up to 60 students can join the Friday speech activity.",
                                "C": "Only Grade 8 students can take part in the Growth Week.",
                                "D": "All four workshops last for exactly two hours.",
                            },
                            "answer": "B",
                            "vocab_tags": ["paint"],
                            "explanation": "正误核对：A 项错（画笔颜料免费）；C 项错（面向 7–9 年级）；D 项错（时长为 75–90 分钟不等）；B 项与工作坊 4 '60 students max' 完全一致。",
                        },
                    ],
                },
                # ---------- 笔试三 B 篇：阅读理解 热点文化说明文 (5×2=10分) ----------
                {
                    "section_id": "w_04_reading_b",
                    "question_type_id": "w_read_comprehension",
                    "blueprint_slot_id": "zk_06_reading_ab",
                    "section_no": "三 · B",
                    "title": "阅读理解 · B 篇（本节共 5 小题，每小题 2 分，共 10 分）",
                    "score": 10,
                    "instruction": "阅读下面短文，从每小题所给的四个选项中选出最佳答案。",
                    "topic_badge": "热点文化 · 《哪吒之魔童闹海》与不完美英雄",
                    "figure": "./assets/exams/fltrp-8a-u1-mock-a/nezha_stage.webp",
                    "figure_caption": "银幕上打破偏见的“不完美英雄”为何打动当代青少年",
                    "passage_title": "Why Imperfect Heroes Shine on the Silver Screen",
                    "passage_paragraphs": [
                        (
                            "In 2025, the Chinese animated film Ne Zha 2 took the silver screen by storm and broke box office records around the world. "
                            "Many teenagers have already watched it twice or even three times. What makes this young hero so popular? "
                            "Unlike traditional \"perfect\" heroes, Ne Zha looks different from other children and is often misunderstood at first."
                        ),
                        (
                            "In the story, people around Ne Zha judge him by his looks and background. At times, those unfair words hurt him deeply. "
                            "However, Ne Zha refuses to let prejudice (偏见) or fear hold him back. Instead of hiding away, he faces danger bravely to protect his family and friends. "
                            "\"My life is in my own hands,\" his famous message reminds viewers that our true value comes from our choices and actions, not from other people's labels."
                        ),
                        (
                            "Psychologists say that stories about imperfect characters are especially meaningful for middle school students. "
                            "During the teenage years, many students worry about their height, grades, or small differences. "
                            "When they see a character on the silver screen accept who he is and grow stronger, they feel understood. "
                            "In fact, classic world literature has shared the same wisdom for over a century. In The Wonderful Wizard of Oz, Dorothy and her friends think they are missing a brain, a heart, or courage—yet through their journey, they discover they have had those excellent qualities all along."
                        ),
                        (
                            "Therefore, whether in modern Chinese films or classic books, great characters teach us a timeless truth: "
                            "being different is not a weakness. Once you stop doubting yourself and stick to what is right, nothing is impossible."
                        ),
                    ],
                    "questions": [
                        {
                            "num": 26,
                            "stem": "Why is Ne Zha different from traditional \"perfect\" heroes according to Paragraph 1?",
                            "options": {
                                "A": "He never makes any mistakes.",
                                "B": "He looks different and is often misunderstood at first.",
                                "C": "He comes from a British storybook.",
                                "D": "He has no family or friends.",
                            },
                            "answer": "B",
                            "vocab_tags": ["the silver screen", "already", "difference"],
                            "explanation": "细节题：第一段末句直接给出 'Ne Zha looks different from other children and is often misunderstood at first.'，故选 B。",
                        },
                        {
                            "num": 27,
                            "stem": "What does the underlined phrase \"hold him back\" in Paragraph 2 probably mean?",
                            "options": {
                                "A": "Make him run faster.",
                                "B": "Help him make more friends.",
                                "C": "Stop him from moving forward.",
                                "D": "Invite him to a party.",
                            },
                            "answer": "C",
                            "vocab_tags": ["fear", "instead", "value"],
                            "explanation": "词义猜测（呼应 Unit 1 官方注释 #7）：后句转折 'Instead of hiding away, he faces danger bravely' 说明不让偏见和恐惧“阻止自己前进”，故选 C。",
                        },
                        {
                            "num": 28,
                            "stem": "Why does the writer mention The Wonderful Wizard of Oz in Paragraph 3?",
                            "options": {
                                "A": "To show that books are better than films.",
                                "B": "To show that classic literature also teaches us to discover our inner qualities.",
                                "C": "To prove that Dorothy is braver than Ne Zha.",
                                "D": "To introduce a new cinema in China.",
                            },
                            "answer": "B",
                            "vocab_tags": ["literature", "wizard", "brain", "excellent", "quality"],
                            "explanation": "举例目的题：第三段前句主题句指出 'classic world literature has shared the same wisdom for over a century'，引用《绿野仙踪》正是为了佐证经典文学同样教人发掘内在美好品质。",
                        },
                        {
                            "num": 29,
                            "stem": "What can we infer about teenagers from Paragraph 3?",
                            "options": {
                                "A": "They never worry about their looks or grades.",
                                "B": "They only like watching cartoons about robots.",
                                "C": "Stories of imperfect heroes can encourage them to accept themselves.",
                                "D": "They should not read books from a century ago.",
                            },
                            "answer": "C",
                            "vocab_tags": ["height", "character"],
                            "explanation": "推理判断题：第三段说明青少年常因身高、成绩、差异焦虑，看到银幕角色接纳自我并变强时会感到被理解，可合理推出这类故事能鼓励他们接纳自己。",
                        },
                        {
                            "num": 30,
                            "stem": "What is the main idea of the passage?",
                            "options": {
                                "A": "How to make an animated film quickly.",
                                "B": "Why imperfect heroes inspire us to accept differences and believe in ourselves.",
                                "C": "How to break box office records around the world.",
                                "D": "Why teenagers should stop watching films.",
                            },
                            "answer": "B",
                            "vocab_tags": ["therefore", "doubt", "stick to", "nothing", "impossible"],
                            "explanation": "主旨大意题：标题与末段总结均围绕“不完美英雄如何激励我们接纳不同、相信自己”，故选 B。",
                        },
                    ],
                },
                # ---------- 笔试三 C 篇：配对阅读 左5配右7 (5×2=10分) ----------
                {
                    "section_id": "w_05_reading_c",
                    "question_type_id": "w_read_info_matching",
                    "blueprint_slot_id": "zk_07_reading_c_match",
                    "section_no": "三 · C",
                    "title": "阅读理解 · C 篇 配对阅读（本节共 5 小题，每小题 2 分，共 10 分）",
                    "score": 10,
                    "instruction": "配对阅读。左栏是五位初二同学在成长中遇到的困惑或兴趣，右栏是七个大湾区青少年成长项目的简介（A–G）。请为每位同学匹配最合适的项目（有两项多余）。",
                    "topic_badge": "广东特色题型 · 左 5 配右 7",
                    "left_items": [
                        {
                            "num": 31,
                            "text": "Li Ming is the tallest boy in his class and always sits in the last row. He feels awkward about his height and wants to turn it into an advantage.",
                            "answer": "C",
                            "clue": "关键词：tallest / last row / height → 对应 C（Tall & Proud Sports Camp：helps tall teenagers build confidence & basketball skills）。",
                            "vocab_tags": ["row", "height"],
                        },
                        {
                            "num": 32,
                            "text": "Wang Yu loves classic literature. She wants to read stories about characters searching for their true values and discuss them with book lovers.",
                            "answer": "F",
                            "clue": "关键词：classic literature / characters / values → 对应 F（Classic Story Salon：The Blue Bird, Pinocchio & Wizard of Oz）。",
                            "vocab_tags": ["literature", "character", "value"],
                        },
                        {
                            "num": 33,
                            "text": "Chen Xin gets very nervous in crowded halls. She wants to overcome her fear of speaking in public and become a confident presenter.",
                            "answer": "A",
                            "clue": "关键词：crowded / fear of speaking in public → 对应 A（Young Speakers Club：beat stage fear & practise in front of crowds）。",
                            "vocab_tags": ["crowded", "fear"],
                        },
                        {
                            "num": 34,
                            "text": "Zhang Tao dreams of running faster in the school 100-metre race. He needs a scientific training plan to shave seconds off his personal record.",
                            "answer": "E",
                            "clue": "关键词：100-metre race / scientific training plan / seconds → 对应 E（Greater Bay Junior Sprinter Lab：scientific speed drills）。",
                            "vocab_tags": ["scientific", "second"],
                        },
                        {
                            "num": 35,
                            "text": "Mei Ling enjoys painting. She wants to learn how to use bright colours to celebrate personal differences through creative self-portraits.",
                            "answer": "B",
                            "clue": "关键词：painting / bright colours / personal differences → 对应 B（\"Every Mark Is Art\" Studio：paint creative self-portraits）。",
                            "vocab_tags": ["paint", "bright", "difference"],
                        },
                    ],
                    "right_items": [
                        {
                            "label": "A",
                            "title": "Young Speakers Confidence Club",
                            "text": "Afraid of talking in front of a crowd? Our warm mentors help shy teenagers beat stage fear step by step through fun 2-minute speeches every Saturday.",
                        },
                        {
                            "label": "B",
                            "title": "\"Every Mark Is Art\" Creative Studio",
                            "text": "Grab a brush! Use bright colours to paint creative self-portraits that turn every unique feature and personal difference into proud artwork.",
                        },
                        {
                            "label": "C",
                            "title": "Tall & Proud Youth Sports Camp",
                            "text": "Designed especially for tall middle schoolers! Learn healthy posture, basketball teamwork, and how to feel truly proud of your height.",
                        },
                        {
                            "label": "D",
                            "title": "Lingnan Weekend Cooking Kitchen",
                            "text": "Learn how to make traditional Cantonese dim sum and sweet fruit cakes with professional chefs. Open to families every Sunday morning.",
                        },
                        {
                            "label": "E",
                            "title": "Greater Bay Junior Sprinter Lab",
                            "text": "Want to cut precious seconds off your 100m time? Former track athletes guide young runners with scientific warm-ups and starting techniques.",
                        },
                        {
                            "label": "F",
                            "title": "\"Find Your Value\" Classic Reading Salon",
                            "text": "Join fellow book fans to read world literature such as The Blue Bird and The Wonderful Wizard of Oz, exploring how characters discover inner values.",
                        },
                        {
                            "label": "G",
                            "title": "British History & Stamp Exhibition",
                            "text": "Visit the city museum this month to see over 300 rare stamps and old postcards from British history. Free audio guides provided.",
                        },
                    ],
                },
                # ---------- 笔试四：短文填空 12选10 (10×1.5=15分) ----------
                {
                    "section_id": "w_06_word_cloze",
                    "question_type_id": "w_read_word_cloze_12to10",
                    "blueprint_slot_id": "zk_08_word_cloze",
                    "section_no": "四",
                    "title": "短文填空（本大题共 10 小题，每小题 1.5 分，共 15 分）",
                    "score": 15,
                    "instruction": "请从方框内选择适当的词，并根据需要用其正确形式填空，使文章语法正确、完整连贯。注意：每空一词，每词仅用一次，有两词为多余项。",
                    "topic_badge": "广东核心拉分题 · 12 选 10 选词变形",
                    "word_box": [
                        "although", "change", "doubt", "fear", "instead", "nothing",
                        "quick", "satisfy", "second", "stick", "succeed", "wise",
                    ],
                    "unused_words": ["nothing", "wise"],
                    "passage_title": "90 Days to Break My Own Record",
                    "passage_text": (
                        "___36___ I loved watching the 15th National Games on TV, I was always the slowest runner in my PE class. "
                        "Full of ___37___ about myself, I almost gave up before our autumn sports meet. "
                        "One afternoon, my PE teacher told me Su Bingtian's story and advised me to focus on my own progress ___38___ of comparing myself with others.\n\n"
                        "That evening, I made a 90-day running plan. Every morning, I got up ___39___ at 6:30 and practised starting on the school playground. "
                        "At first, my legs hurt and I was worried about falling behind, yet I chose to face my ___40___ bravely. "
                        "Even on cold or rainy days, I ___41___ to my training schedule without missing a single week.\n\n"
                        "Finally, race day arrived. I ran with all my heart and cut two full ___42___ off my old 100-metre record! "
                        "I did not win first place, yet I felt truly ___43___ with my hard work. "
                        "This 90-day journey has truly ___44___ me into a braver person. "
                        "Now I believe that anyone can become ___45___ as long as they keep trying."
                    ),
                    "questions": [
                        {
                            "num": 36,
                            "base_word": "although",
                            "answer": "Although",
                            "change_type": "句首首字母大写",
                            "grammar_id": "gram_23_conjunctions",
                            "explanation": "表让步转折“虽然我喜欢看十五运会，但在体育课上总跑最慢”，位于句首必须大写首字母（漏大写扣 0.5 分！）。",
                        },
                        {
                            "num": 37,
                            "base_word": "doubt",
                            "answer": "doubts",
                            "change_type": "名词变复数",
                            "grammar_id": "gram_01_countable_nouns_plural",
                            "explanation": "`full of + 可数名词复数`（充满对自己的疑虑），Unit 1 原文高频复数形式 doubts。",
                        },
                        {
                            "num": 38,
                            "base_word": "instead",
                            "answer": "instead",
                            "change_type": "原形（固定短语）",
                            "grammar_id": "gram_22_prepositions",
                            "explanation": "固定短语 `instead of doing`（而不是拿自己和别人比较），对应 Unit 1 官方注释 #4。",
                        },
                        {
                            "num": 39,
                            "base_word": "quick",
                            "answer": "quickly",
                            "change_type": "形容词→副词",
                            "grammar_id": "gram_12_adverb_basic_forms",
                            "explanation": "修饰动词短语 got up（迅速起床），需将 quick 变为副词 quickly。",
                        },
                        {
                            "num": 40,
                            "base_word": "fear",
                            "answer": "fears",
                            "change_type": "名词变复数",
                            "grammar_id": "gram_01_countable_nouns_plural",
                            "explanation": "呼应 Unit 1 课文 `fight/face one's fears`（勇敢直面内心的恐惧），用复数形式 fears。",
                        },
                        {
                            "num": 41,
                            "base_word": "stick",
                            "answer": "stuck",
                            "change_type": "不规则动词过去式",
                            "grammar_id": "gram_43_tense_simple_past",
                            "explanation": "呼应 Unit 1 注释 #10 `stick to`（坚持）；本段全篇叙述过去的 90 天训练经历，用不规则过去式 stuck。",
                        },
                        {
                            "num": 42,
                            "base_word": "second",
                            "answer": "seconds",
                            "change_type": "名词变复数",
                            "grammar_id": "gram_01_countable_nouns_plural",
                            "explanation": "前有数词 two full（整整两秒），second 必须变复数 seconds。",
                        },
                        {
                            "num": 43,
                            "base_word": "satisfy",
                            "answer": "satisfied",
                            "change_type": "动词→-ed 形容词",
                            "grammar_id": "gram_10_adjective_basic_forms",
                            "explanation": "固定搭配 `feel/be satisfied with...`（对……感到满意），修饰人的感受用 -ed 形容词 satisfied。",
                        },
                        {
                            "num": 44,
                            "base_word": "change",
                            "answer": "changed",
                            "change_type": "现在完成时过去分词",
                            "grammar_id": "gram_47_tense_present_perfect",
                            "explanation": "前有 `has truly`，构成现在完成时 `has + 过去分词`（真正改变了我），严格一空一词填 changed。",
                        },
                        {
                            "num": 45,
                            "base_word": "succeed",
                            "answer": "successful",
                            "change_type": "动词→形容词",
                            "grammar_id": "gram_10_adjective_basic_forms",
                            "explanation": "系动词 become 后接形容词作表语，将动词 succeed 变形为 Unit 1 规范词 successful。",
                        },
                    ],
                },
                # ---------- 笔试五 A：读写综合 · 回答问题 (5×2=10分) ----------
                {
                    "section_id": "w_07_answer_questions",
                    "question_type_id": "w_read_answer_questions",
                    "blueprint_slot_id": "zk_09_answer_questions",
                    "section_no": "五 · A",
                    "title": "读写综合 · A. 回答问题（本节共 5 小题，每小题 2 分，共 10 分）",
                    "score": 10,
                    "instruction": "请阅读下面短文，根据所提供的信息，回答五个问题。要求所写答案语法正确、信息完整切题。",
                    "topic_badge": "大湾区中学生“成长印记”分享会",
                    "passage_title": "Teenagers Celebrate Their \"Growth Marks\" in Foshan",
                    "passage_paragraphs": [
                        (
                            "Last Sunday afternoon, a special sharing event called \"This Is Me: Celebrate Your Growth Marks\" was held at Foshan Youth Cultural Centre. "
                            "More than 150 middle school students from across the Greater Bay Area came together to talk openly about how they learnt to accept themselves."
                        ),
                        (
                            "One of the most popular speakers was Zhou Lin, a 14-year-old Grade 8 student. "
                            "She told the audience that she used to hate her tall height and shy voice. Whenever she walked into a crowded room, she tried to sit in the back row and stay silent. "
                            "Things changed last spring when her English teacher invited her to join the school drama club. "
                            "Instead of saying no, Zhou Lin decided to challenge herself. She practised speaking aloud every evening and stuck to her goal. "
                            "So far, she has already acted in two school plays and won warm applause from her classmates."
                        ),
                        (
                            "Ms. Liang, the organiser of the event, said she was truly proud of the young speakers. "
                            "\"Every student has doubts and fears while growing up,\" she said. \"Nothing is impossible as long as you accept your differences and stick to your goals.\""
                        ),
                    ],
                    "questions": [
                        {
                            "num": 46,
                            "stem": "Where was the sharing event held last Sunday afternoon?",
                            "answer": "At Foshan Youth Cultural Centre. / It was held at Foshan Youth Cultural Centre.",
                            "scoring_tip": "Where 提问简答必须保留介词 At（漏介词扣 0.5 分），专有名词首字母大写。",
                            "grammar_id": "gram_22_prepositions",
                        },
                        {
                            "num": 47,
                            "stem": "How old is Zhou Lin?",
                            "answer": "14 years old. / She is 14 (years old).",
                            "scoring_tip": "数字细节精准：a 14-year-old Grade 8 student → 14 (years old)。",
                            "grammar_id": "gram_20_cardinal_numbers",
                        },
                        {
                            "num": 48,
                            "stem": "What did Zhou Lin use to hate about herself?",
                            "answer": "Her tall height and shy voice. / She used to hate her tall height and shy voice.",
                            "scoring_tip": "要点完整：必须同时答出 height 与 voice 两项（漏一项扣 1 分）。",
                            "grammar_id": None,
                        },
                        {
                            "num": 49,
                            "stem": "How many school plays has Zhou Lin acted in so far?",
                            "answer": "Two. / She has acted in two school plays (so far).",
                            "scoring_tip": "现在完成时精准定位：So far, she has already acted in two school plays。",
                            "grammar_id": "gram_47_tense_present_perfect",
                        },
                        {
                            "num": 50,
                            "stem": "According to Ms. Liang, what should teenagers do to make \"nothing is impossible\" come true?",
                            "answer": "They should accept their differences and stick to their goals. / Accept their differences and stick to their goals.",
                            "scoring_tip": "人称转换红线：原文为 you/your，转述时应规范转换为 they/their（或用动词原形短语作答）。",
                            "grammar_id": "gram_15_possessive_pronouns",
                        },
                    ],
                },
                # ---------- 笔试五 B：读写综合 · 书面表达 (15分) ----------
                {
                    "section_id": "w_08_essay",
                    "question_type_id": "w_write_mindmap_essay",
                    "blueprint_slot_id": "zk_10_essay",
                    "section_no": "五 · B",
                    "title": "读写综合 · B. 书面表达（共 15 分）",
                    "score": 15,
                    "instruction": (
                        "假设你是李华，你校英文报正以 \"A Moment That Changed Me\" 为题开展征文活动，呼应“接纳自我、突破不可能”的成长主题。"
                        "请你根据以下思维导图提示，写一篇约 80 词的英语短文投稿。"
                    ),
                    "topic_badge": "思维导图作文 · 内容 6 分 + 语言 9 分",
                    "mindmap": {
                        "root": "A Moment That Changed Me",
                        "branches": [
                            {
                                "title": "1. Before（曾经的困扰）",
                                "items": [
                                    "• Something you were not satisfied with / a fear you had",
                                    "• How it made you feel (e.g. shy / nervous / doubted myself)",
                                ],
                            },
                            {
                                "title": "2. Turning Point（转变与突破）",
                                "items": [
                                    "• Who encouraged you or what happened",
                                    "• What you did (instead of giving up / stuck to...)",
                                ],
                            },
                            {
                                "title": "3. Now（现在的改变与感悟）",
                                "items": [
                                    "• How you have changed (use Present Perfect: have already...)",
                                    "• Your advice to other teenagers",
                                ],
                            },
                        ],
                    },
                    "requirements": [
                        "须完整覆盖思维导图三个分支要点，并作适当拓展；",
                        "文中至少准确使用 2 处现在完成时（have/has + 过去分词）及 2 个 Unit 1 核心表达（如 instead of / stick to / accept differences / as long as）；",
                        "词数约 80 词，开头已给出，不计入总词数；不得出现真实校名和人名。",
                    ],
                    "starter": "Everyone has something they used to dislike or fear about themselves. For me, ...",
                    "model_essay": (
                        "Everyone has something they used to dislike or fear about themselves. "
                        "For me, I was never satisfied with my quiet voice and always felt nervous speaking in a crowded classroom. "
                        "Doubts and fears often held me back.\n\n"
                        "Things changed last term when my English teacher encouraged me to join our school speech club. "
                        "Instead of hiding in the back row, I decided to start from zero. "
                        "I practised reading aloud for twenty minutes every evening and stuck to my plan.\n\n"
                        "Now I have already given two English speeches on stage, and this experience has truly changed me. "
                        "I have learnt that nothing is impossible as long as we accept our differences and keep trying."
                    ),
                    "model_word_count": 108,
                    "rubric": [
                        {"label": "内容分（6分）", "detail": "Before 困扰（2分）+ Turning Point 过程（2分）+ Now 改变与感悟（2分）。缺一项要点直接扣 2 分。"},
                        {"label": "语言分（9分）", "detail": "一档 8–9 分：时态切换精准（过去经历用一般过去时，现在改变用现在完成时），自然运用 instead of / hold back / stick to / as long as；二档 6–7 分：表达清楚、少量小错；三档 4–5 分；四档 0–3 分。"},
                        {"label": "扣分红线", "detail": "词数少于 60 词降档扣分；未体现现在完成时扣 1 分；通篇照抄 A 篇原文 0 分。"},
                    ],
                },
            ],
        },
    },
    # ==================== 试卷知识点总览 ====================
    "knowledge_overview": {
        "summary_note": "本卷以佛山/广东 2025–2026 中考 120 分全卷题型为表，精准锚定外研社 8-A Unit 1 核心词汇、现在完成时 (1) 及全部 10 条官方课文注释。",
        "grammar_distribution": [
            {"grammar_id": "gram_47_tense_present_perfect", "seq_no": 47, "name": "现在完成时", "role": "单元主核", "items": "听说 Q2/Q3/Q6/Q9/Q11 · 语法选择 Q7/Q9/Q10 · 短文填空 Q44 · 回答问题 Q49 · 书面表达", "weight_note": "核心必考（already / yet / ever / so far / since + 过去分词）"},
            {"grammar_id": "gram_43_tense_simple_past", "seq_no": 43, "name": "一般过去时", "role": "时态对比", "items": "听说 Q12 · 语法选择 Q8 · 短文填空 Q41 · 作文主体段", "weight_note": "与现在完成时辨析（Last Friday 等具体过去时间必须退回过去时）"},
            {"grammar_id": "gram_22_prepositions", "seq_no": 22, "name": "介词", "role": "课内注释联动", "items": "听说 Q7 · 语法选择 Q2 · 短文填空 Q38 · 回答问题 Q46", "weight_note": "with + n. 伴随原因 / instead of / Where 简答留介词"},
            {"grammar_id": "gram_23_conjunctions", "seq_no": 23, "name": "连词", "role": "高频句法", "items": "语法选择 Q6 · 短文填空 Q36 · 阅读 B / 作文", "weight_note": "although 引导让步状语从句（绝不与 but 连用）+ as long as"},
            {"grammar_id": "gram_01_countable_nouns_plural", "seq_no": 1, "name": "可数名词单复数", "role": "短文填空高频", "items": "短文填空 Q37(doubts) / Q40(fears) / Q42(seconds)", "weight_note": "12 选 10 必考词形变化"},
            {"grammar_id": "gram_10_adjective_basic_forms", "seq_no": 10, "name": "形容词与副词变形", "role": "词性转换", "items": "语法选择 Q5(quickly) · 短文填空 Q39(quickly)/Q43(satisfied)/Q45(successful)", "weight_note": "动词/形容词转 -ly 副词、-ed/-ful 形容词"},
            {"grammar_id": "gram_54_nonfinite_verb_ing", "seq_no": 54, "name": "动词-ing形式", "role": "介词搭配", "items": "语法选择 Q3 (instead of showing)", "weight_note": "介词后接动名词 doing"},
            {"grammar_id": "gram_16_reflexive_pronouns", "seq_no": 16, "name": "反身代词", "role": "滚动复现", "items": "语法选择 Q4 (myself)", "weight_note": "自我认知主题高频词 myself / themselves"},
            {"grammar_id": "gram_24_articles", "seq_no": 24, "name": "冠词", "role": "滚动复现", "items": "语法选择 Q1 (a bright red birthmark)", "weight_note": "广东语法选择第一空经典考法"},
        ],
        "unit_notes_coverage": [
            {"note_no": 1, "expr": "feel like (a disaster)", "printed_page": "p.105", "exam_locations": "听说三独白 · 完形填空 Q14"},
            {"note_no": 2, "expr": "with + n. 表原因/伴随", "printed_page": "p.105", "exam_locations": "语法选择 Q2 (With so many eyes around me)"},
            {"note_no": 3, "expr": "right beside", "printed_page": "p.105", "exam_locations": "语法选择第 2 段语境"},
            {"note_no": 4, "expr": "instead of doing", "printed_page": "p.105–106", "exam_locations": "听说二 Q6 · 语法选择 Q3 · 短文填空 Q38 · 书面表达"},
            {"note_no": 5, "expr": "clouds / sunny 象征手法", "printed_page": "p.106", "exam_locations": "阅读 A/B 情感与自我认同主线"},
            {"note_no": 6, "expr": "Nothing is impossible (I'm possible)", "printed_page": "p.106", "exam_locations": "听说一 · 完形末句 · 阅读 B 末句 · 回答问题 Q50"},
            {"note_no": 7, "expr": "hold... back 阻碍前进", "printed_page": "p.106", "exam_locations": "听说二 Q4 · 完形填空 Q15 · 阅读 B Q27（词义猜测原题！）"},
            {"note_no": 8, "expr": "苏炳添与百米突破精神", "printed_page": "p.107", "exam_locations": "听说二/三 · 阅读 A · 短文填空全文"},
            {"note_no": 9, "expr": "clock (v.) 跑出/用时", "printed_page": "p.107", "exam_locations": "听说三独白 (clocked 13.2 seconds)"},
            {"note_no": 10, "expr": "as long as / stick to", "printed_page": "p.107", "exam_locations": "听说一/三 · 完形 Q18 · 短文填空 Q41 · 回答问题 Q50 · 作文"},
        ],
    },
    # ==================== 试卷双层单词表（Layer 1 由 ETL 自动扫描规范词库生成，Layer 2 为本卷语境抽词与热点短语） ====================
    "vocab_sheet": {
        "pedagogical_note": "采用“双层单词表”策略：第一层自动盘点本卷复现的 8-A Unit 1 课内必背词（查漏补缺，打牢基本盘）；第二层从本卷真实热点语境抽取高频中考迁移词与短语（带着做题印象去背，记忆留存率远高于孤立背词表）。",
        "layer1_unit_core": [],  # Populated deterministically by build_db.py from vocab_canonical.json
        "layer2_context_extract": [
            {"word": "hold ... back", "phonetic": "/həʊld bæk/", "pos": "phrase", "meaning_zh": "阻碍……前进；抑制", "locations": "听说二 Q4 · 完形 Q15 · 阅读 B Q27", "example": "Ne Zha refuses to let prejudice or fear hold him back.", "tier": "高频核心短语"},
            {"word": "start from zero", "phonetic": "/stɑːt frəm ˈzɪərəʊ/", "pos": "phrase", "meaning_zh": "从零开始", "locations": "听说三 · 完形 Q12 · 书面表达", "example": "They had no ready model to copy, so they had to start from zero.", "tier": "高频核心短语"},
            {"word": "instead of", "phonetic": "/ɪnˈsted əv/", "pos": "prep_phrase", "meaning_zh": "代替；而不是（后接名词或动名词）", "locations": "语法选择 Q3 · 短文填空 Q38 · 回答问题", "example": "Instead of hiding away, he faces danger bravely.", "tier": "高频核心短语"},
            {"word": "as long as", "phonetic": "/æz lɒŋ æz/", "pos": "conj.", "meaning_zh": "只要（引导条件状语从句）", "locations": "听说一/三 · 短文填空 · 回答问题 Q50", "example": "Nothing is impossible as long as you try and stick to it.", "tier": "高频核心短语"},
            {"word": "give up", "phonetic": "/ɡɪv ʌp/", "pos": "phrasal_v.", "meaning_zh": "放弃", "locations": "听说三 Q11 · 完形末段 · 短文填空", "example": "Have you ever thought about giving up during your training?", "tier": "高频核心短语"},
            {"word": "sign up (for)", "phonetic": "/saɪn ʌp/", "pos": "phrasal_v.", "meaning_zh": "报名参加", "locations": "听说二 Q9 · 阅读 A Q21", "example": "Over two hundred students have already signed up for the event.", "tier": "中考高频迁移词"},
            {"word": "confidence", "phonetic": "/ˈkɒnfɪdəns/", "pos": "n.", "meaning_zh": "自信；信心（adj. confident）", "locations": "听说二 · 阅读 A · 配对阅读 A", "example": "Give a 2-minute English speech to speak with confidence.", "tier": "中考高频迁移词"},
            {"word": "encourage", "phonetic": "/ɪnˈkʌrɪdʒ/", "pos": "v.", "meaning_zh": "鼓励（encourage sb. to do sth.）", "locations": "阅读 B Q29 · 书面表达", "example": "My English teacher encouraged me to join our school speech club.", "tier": "中考高频迁移词"},
            {"word": "progress", "phonetic": "/ˈprəʊɡres/", "pos": "n.", "meaning_zh": "进步；进展（不可数名词）", "locations": "短文填空", "example": "Focus on your own progress instead of comparing with others.", "tier": "中考高频迁移词"},
            {"word": "challenge", "phonetic": "/ˈtʃælɪndʒ/", "pos": "n./v.", "meaning_zh": "挑战（challenge oneself 挑战自我）", "locations": "完形 · 回答问题", "example": "Zhou Lin decided to challenge herself.", "tier": "中考高频迁移词"},
            {"word": "balance", "phonetic": "/ˈbæləns/", "pos": "n./v.", "meaning_zh": "平衡（keep balance 保持平衡）", "locations": "完形", "example": "Their biggest problem was keeping balance on hills and turns.", "tier": "中考高频迁移词"},
            {"word": "schedule", "phonetic": "/ˈʃedjuːl/", "pos": "n.", "meaning_zh": "日程表；训练计划", "locations": "短文填空", "example": "I stuck to my training schedule without missing a single week.", "tier": "中考高频迁移词"},
            {"word": "advantage", "phonetic": "/ədˈvɑːntɪdʒ/", "pos": "n.", "meaning_zh": "优势；有利条件", "locations": "配对阅读 Q31", "example": "He wants to turn his height into an advantage.", "tier": "中考高频迁移词"},
            {"word": "misunderstand", "phonetic": "/ˌmɪsʌndəˈstænd/", "pos": "v.", "meaning_zh": "误解（过去分词 misunderstood）", "locations": "阅读 B Q26", "example": "Ne Zha looks different and is often misunderstood at first.", "tier": "中考高频迁移词"},
            {"word": "beauty filter", "phonetic": "/ˈbjuːti ˈfɪltə(r)/", "pos": "n. phrase", "meaning_zh": "美颜滤镜（热点词）", "locations": "听说二 · 语法选择", "example": "She hasn't used any beauty filters yet this month.", "tier": "2025–2026 热点词"},
            {"word": "humanoid robot", "phonetic": "/ˈhjuːmənɔɪd ˈrəʊbɒt/", "pos": "n. phrase", "meaning_zh": "人形机器人（热点词）", "locations": "完形填空", "example": "A humanoid robot half-marathon in China caught the eyes of the world.", "tier": "2025–2026 热点词"},
            {"word": "the 15th National Games", "phonetic": "/ˈnæʃnəl ɡeɪmz/", "pos": "n. phrase", "meaning_zh": "第十五届全国运动会（2025 粤港澳主场热点）", "locations": "听说一 · 阅读 A · 短文填空", "example": "The 15th National Games has brought bright energy to the Greater Bay Area.", "tier": "2025–2026 热点词"},
            {"word": "prejudice", "phonetic": "/ˈpredʒudɪs/", "pos": "n.", "meaning_zh": "偏见（热点阅读加注词）", "locations": "阅读 B", "example": "Ne Zha refuses to let prejudice or fear hold him back.", "tier": "2025–2026 热点词"},
            {"word": "self-portrait", "phonetic": "/ˌself ˈpɔːtrət/", "pos": "n.", "meaning_zh": "自画像", "locations": "配对阅读 Q35", "example": "Paint creative self-portraits that celebrate personal differences.", "tier": "语境拓词"},
            {"word": "box office", "phonetic": "/ˈbɒks ɒfɪs/", "pos": "n. phrase", "meaning_zh": "票房（热点电影词）", "locations": "阅读 B", "example": "Ne Zha 2 broke box office records around the world.", "tier": "2025–2026 热点词"},
        ],
    },
}
