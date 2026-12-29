# FurPledge — Demo Video Script

- **总时长：** 2:45（165 秒），上限 3:00。
- **英文旁白：** 380 词，按全片时长折算 138.2 词/分钟；按 140 词/分钟朗读约需 163 秒。
- **目标：** 视频初筛前 100 名。第一帧即进入真实在线 Demo，前 30 秒内完成新照片上传、浏览器端推理和模拟赞助触发。不用片头 PPT，不做花哨剪辑。

## 录制准备（中文导演备注）

- 使用公开在线 Demo，录制 1920×1080 画面，浏览器缩放 110%–125%，关闭通知并隐藏个人标签页。添加准确的英文字幕。
- 录制前在 **Public Ledger** 点击 **Reset demo data** 重置，并恢复默认品牌设置（单次 RM 2.50、每日 3 次）。模型在首次选择照片时才加载。若首次加载影响开场节奏，可剪去等待过程，但不得伪造评分结果。
- 准备本地文件：一张可通过的新宠物照片、同一文件、该照片的 20% 中心裁剪副本，以及另一张用于救助人工具箱的照片。优先使用 CC0 或自有照片，录前完整彩排一次。
- 全片保留界面上的 **Synthetic Demo Data / Simulated Transactions** 声明，不要裁掉。
- **账本篡改是持久修改**，只能通过重置恢复。建议：篡改片段在另一个独立浏览器配置中，用同样的演示流程单独录制；或先完成后续页面录制，再回到账本补录篡改片段。剪辑时不要让篡改后的金额出现在后续品牌后台。
- 模型训练数据来源若出现在画面或字幕中，注明 **Source: PetFinder.my starter datasets (Kaggle)**。

## 0:00–0:20 — 开场：在线 Demo 上传新照片

**时长：** 20 秒｜**旁白：** 45 词｜**语速：** 135.0 词/分钟

**画面操作：**

- 第一帧直接展示已部署的 FurPledge 线上站 Daily Challenge 页，保留浏览器地址栏。开拍前已选好与照片匹配的挑战主题（如 **Sunny portrait**）。
- 0:01 起点击 **Upload a photo**，从本地选择一张事先验证可通过的新宠物照片（CC0 或自有照片，不要用内置样例按钮）。
- 画面停留在分析结果：照片分数、**Approved**、RM 2.50 模拟赞助及各宠物分配。

**屏幕高亮：** 照片预览、浏览器本地评分、Approved、RM 2.50。画面中保留页面自带的 **Synthetic Demo Data / Simulated Transactions** 声明。

**Voiceover (English):** I'm uploading a new pet photo to FurPledge right now. Our trained ONNX model scores it directly in the browser, so the photo stays on my device. Approved! A simulated brand contribution now goes to rescue animals, and I can see exactly where it goes.

## 0:20–0:55 — 痛点、持续互动与防刷

**时长：** 35 秒｜**旁白：** 81 词｜**语速：** 138.9 词/分钟

**画面操作：**

- 0:20–0:30 向下滚动，展示连续打卡、守护积分和可下载分享卡片。
- 0:30–0:42 再次上传同一张照片，展示 **Blocked · duplicate**；随后上传预先准备的该照片 20% 中心裁剪副本，展示同样被拦截。
- 0:42–0:48 点击 **Blurry cat** 样例，展示 **Blocked · low quality**。
- 0:48–0:55 滚动到防刷日志，指出被拦截记录没有产生新的赞助。

**屏幕高亮：** 分享卡片；重复图片拦截原因；低质量拦截。可加一行字幕：Duplicate filter: 99.9% mean TPR, 0.006% FPR (held-out benchmark)。

**Voiceover (English):** A lonely Donate Now button is easy to ignore. Meanwhile, many individual rescuers pay for food and vet bills themselves. FurPledge makes helping fun, and it's free for pet owners. Daily challenges, streaks, and sharing cards encourage people to return. Brands pay only for approved photos. Let me upload the same image again, then a cropped copy. Both are blocked as duplicates. This blurry photo is rejected too. None of these releases any money. Each device also has a daily limit.

## 0:55–1:30 — Care Burden：新增宠物与定向微捐

**时长：** 35 秒｜**旁白：** 81 词｜**语速：** 138.9 词/分钟

**画面操作：**

- 0:55–1:03 进入 **Care Burden**，展示 8 只合成待领养动物的排序，点击一只动物展开照护负担分明细。
- 1:03–1:20 打开新增宠物表单，填写虚构名称（如 Demo senior pet），再修改年龄和健康状况，将其设为老年或受伤宠物。
- 展示表单下方实时变化的长期滞留风险、预期等待时间、照护负担分和推荐筹款目标，点击 **Add to allocation pool**，展示下一笔 RM 10 的分配变化。
- 1:20–1:30 为新宠物或另一只宠物做一笔 RM 25 的一周口粮模拟定向微捐。

**屏幕高亮：** 长期滞留风险及负担分各项贡献；新增宠物后的实时重算；定向微捐。字幕：Long-stay model ROC-AUC 0.747, grouped 5-fold CV。

**Voiceover (English):** So, who receives the money? A LightGBM model estimates whether an animal will still be waiting after one hundred days. Trained on past PetFinder listings, it reached an AUC of zero point seven four seven in grouped cross-validation. I'll add a new pet now. Changing its age updates the predicted risk live. The app combines that risk with health and care needs, and sends more funding to overlooked animals. Donors can also fund a specific item, like a week of food.

## 1:30–2:00 — 公开账本与救助人三语工具箱

**时长：** 30 秒｜**旁白：** 68 词｜**语速：** 136.0 词/分钟

**画面操作：**

- 1:30–1:43 进入 **Public Ledger**，找到刚才的赞助、分配和定向微捐记录；点击 **Verify hash chain**。随后切入篡改片段：点击 **Demo: tamper one amount (+RM 10)**，再次点击 **Verify hash chain**，展示定位到的异常记录。
- 1:43–2:00 进入 **Rescuer Toolkit**，上传另一张本地宠物照片，展示 Pawpularity 预测、12 项构图标签和拍摄建议。
- 切换英文、Bahasa Melayu、中文，展示筹款故事、WhatsApp 消息和社媒文案，并复制其中一条。

**屏幕高亮：** 账本分项资金流、哈希链校验通过与篡改失败；照片诊断；三语一键复制文案。

**Voiceover (English):** Every contribution and allocation enters a hash-chained public ledger, linked to a specific animal and care item. Anyone can verify the complete chain here, and if an entry is altered, verification fails. Rescuers also get a toolkit. This photo model predicts appeal and twelve composition features, then gives shooting advice. From the profile, rescuers can generate a story in English, Malay, or Chinese, and copy it to WhatsApp.

## 2:00–2:25 — 品牌后台、成本与生产演进

**时长：** 25 秒｜**旁白：** 59 词｜**语速：** 141.6 词/分钟

**画面操作：**

- 进入 **Sponsor & Costs**，展示预算上限、单次出资额和每日上限；调整预算或单次出资额，再展示验证漏斗。
- 点击导出 Markdown ESG 报告，并快速打开该文件。
- 向下滚动到成本计算器，对比免费托管与付费兜底档，以及 1,000 MAU 的模拟筹款额。

**屏幕高亮：** 预算封顶、验证漏斗、ESG 报告、可选品牌 Premium 标识；成本计算器中的 $0 浏览器推理。

**Voiceover (English):** Brands set a budget cap and pay only for approved check-ins. This optional premium dashboard shows the verification funnel and exports an ESG impact report. The application is static, and inference runs in the browser, so hosting can be free. A paid fallback costs about five dollars a month. Production would add shared server records and a payment gateway.

## 2:25–2:45 — 验证依据与结尾合规信息卡

**时长：** 20 秒｜**旁白：** 46 词｜**语速：** 138.0 词/分钟

**画面操作：**

- 2:25–2:33 展示已公开的 Kaggle Notebook 中的验证结果，或短暂回到 Demo 的模型卡；不要做成幻灯片讲解。
- 2:33–2:45 切到结尾信息卡，停留至 2:45。结尾卡内容见下。

**屏幕高亮：** Notebook 可复现；结尾卡上的模拟声明、非官方声明、许可证和链接。

**Voiceover (English):** Our public Kaggle notebook reproduces the training and validation from start to finish, and the code is open source. This demo uses simulated transactions and isn't an official PetFinder service. Try FurPledge with your own pet photo today, and help animals still waiting for a home.

## 结尾信息卡（2:33–2:45）

屏幕文字使用英文：

> **FurPledge — Every pet photo funds a rescue**
>
> **Synthetic Demo Data / Simulated Transactions.** No real donations or sponsor settlements.
>
> Competition entry for Kaggle PetFinder.my - AI Fur Good. Not an official PetFinder.my service.
>
> Models trained on PetFinder.my starter datasets provided via Kaggle. Demo photos: CC0.
>
> Code: MIT · Documentation: CC BY 4.0
>
> Live Demo: [LIVE_DEMO_URL] · GitHub: [GITHUB_REPO_URL] · Kaggle Notebook: [KAGGLE_NOTEBOOK_URL]

导演备注：发布前替换所有链接占位符。若使用自有照片作为新输入，将示例照片声明改为 **Demo photos: CC0 or owner's own images**。照片模型若需补充许可说明，可在 YouTube 描述中注明骨干权重来源：timm MobileNetV3-Small（Apache-2.0），上游预训练数据为 ImageNet-1k。检查成片总长在 2:40–2:50 之间，且绝不超过 3:00。
