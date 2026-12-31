# FurPledge 最终提交核对清单

- 竞赛：[PetFinder.my - AI Fur Good](https://www.kaggle.com/competitions/petfinder-ai-fur-good)
- Writeup 提交入口：[Kaggle Projects](https://www.kaggle.com/competitions/petfinder-ai-fur-good/projects)
- **最终截止：2027-03-01 07:59:59（北京时间）**，即 2027-02-28 23:59:59 UTC。建议提前到 2027-02-28 完成。
- 另一节点：Kaggle 接口中的 `kernelsPublishingDisabledDeadline` 为 **2027-02-22 07:59（北京时间）**，含义待在竞赛页面确认。建议尽早发布 Notebook。
- 每队最多 5 人，每队只能提交 **1 份**作品。只有正式提交的 Writeup 才会参评，草稿不参评。

项目链接（2026-12-30 北京时间更新）：

| 项目 | 最终链接 |
|---|---|
| Live Demo | https://liu-liu-creat.github.io/furpledge-ai-fur-good/ |
| GitHub | https://github.com/LIU-LIU-creat/furpledge-ai-fur-good |
| Public Kaggle Notebook | https://www.kaggle.com/code/tengjunliu2026/furpledge-low-cost-on-device-ai-fundraising-model |
| YouTube（`[YOUTUBE_VIDEO_URL]`） | https://youtu.be/f688PP-cl-w（已公开，2:24，检查无问题） |

已确认 GitHub 仓库、Live Demo 首页及照片模型可匿名访问（HTTP 200）。Kaggle Notebook 当前匿名访问返回 HTTP 404，提交前仍需确认其已设为公开。

## 1. 账号与 Persona 身份验证

- [ ] 已用 Kaggle 账号 `tengjunliu2026` 加入主赛并接受规则（此前已完成，提交前再确认一次）。
- [ ] 比赛要求身份验证。请用户本人完成 Kaggle 队伍页上尚未完成的 **Persona 身份验证**，证件信息以用户本人为准，不把证件或验证码写入仓库、Notebook 或 Writeup。
- [ ] 确认竞赛页面最新规则、评审标准和时间线；**Budget Deployment Award** 此前没有官方定义，如已更新，按最新说明调整表述。
- [ ] 三个专项奖（Community Engagement、Premium Feature、Budget Deployment）由所有作品自动参评，无需单独报名。

## 2. GitHub 公开仓库

- [x] 使用用户自己的 GitHub 账号创建公开仓库，推送前端、训练代码、Notebook、可发布的模型权重和文档。
- [ ] 确认根目录包含 **MIT** `LICENSE`；为文档补充明确的 **CC BY 4.0** 声明或许可文件。
- [ ] 发布前检查所有待推送文件、提交历史和 Notebook 输出：不含 API Key、密码、手机号、身份证件或其他个人信息。
- [x] 不上传、不提供下载原始竞赛数据集。确认 `data/`、`node_modules/`、环境文件等未被纳入仓库。
- [x] 保留 `app/public/samples/CREDITS.md` 中的 CC0 照片来源。
- [ ] 按 README 在干净环境中执行 `cd app && npm install && npm run build`，确认可复现。
- [ ] 用无痕窗口打开仓库，确认未登录访客也能查看。

## 3. 在线 Demo 部署

- [x] 部署到 Cloudflare Pages 或 GitHub Pages。Cloudflare Pages：构建命令 `npm run build`，输出目录 `dist`，根目录 `app`。GitHub Pages：发布 `app/dist`。
- [ ] 用无痕窗口和手机打开线上链接，确认评委无需登录即可访问。
- [ ] 现场上传一张新照片，确认浏览器端 ONNX 推理、通过后触发模拟赞助，重复上传被拦截。
- [ ] 在线上新增一只宠物，确认长期滞留风险和分配实时更新；检查五个页面、三语文案、账本校验和品牌报告导出。
- [ ] 页面持续显示 **Synthetic Demo Data / Simulated Transactions**，并注明这是参赛作品，不是 PetFinder.my 官方服务。
- [ ] 确认纯数字筹款，不涉及实物物流；线上页面不向 PetFinder.my 线上网站、App 或接口发送请求。
- [ ] 保持 Demo 在线直至评审结束（预计 2027-04-30 公布结果，可能调整）。

## 4. Kaggle 公开 Notebook

- [ ] 将 `notebooks/furpledge_modeling.ipynb` 导入 Kaggle，附加主赛 `petfinder-ai-fur-good` 的官方数据。
- [ ] 使用 Save & Run All（保存并运行全部）从头到尾运行，确认无报错并成功导出模型。
- [ ] 核对导出的模型和指标与线上 Demo、Writeup 一致；如有差异，统一更正。
- [ ] 将 Notebook 设为 **Public**，并添加到 Writeup 的 **Project Files**。附在 Writeup 上的私有 Notebook 或数据集会在截止后自动公开，因此提前手动公开并检查更稳妥。
- [ ] 再次检查 Notebook 单元格和输出中没有密钥或密码。
- [ ] 确认模型许可披露：照片骨干 `timm/mobilenetv3_small_100.lamb_in1k` 为 Apache-2.0，上游预训练数据为 ImageNet-1k，原条款限制为非商业研究和教育。竞赛要求外部数据和预训练模型允许商业使用，因此这项风险需要在提交前向主办方确认；若不符合要求，切换为仅用起始数据训练的手工特征 GBDT，并同步更新 Demo、Notebook、视频和 Writeup 中的指标。
- [ ] 如 Notebook 或截图使用起始数据，注明来源 PetFinder.my，只使用小子集。

## 5. YouTube 演示视频

- [ ] 按 `submission/DEMO_VIDEO_SCRIPT.md` 录制实际在线 Demo；开头直接上传新照片，展示实时评分和模拟赞助。
- [ ] 检查成片时长 **不超过 3 分钟**（脚本目标 2 分 45 秒），画面清晰，英文旁白和字幕一致。
- [ ] 视频和结尾卡保留模拟交易声明、数据来源、非官方服务声明及开源许可信息。
- [ ] 使用用户的 YouTube 账号上传，可见性设为 **公开（Public）**；若主办方和 Kaggle 页面接受 **不列出（Unlisted）**，也可使用，但优先公开。不要设为私享（Private）。
- [ ] 用无痕窗口播放，确认评委可直接观看；回到 YouTube 嵌入 Writeup 的预览中再检查一次。

## 6. Kaggle Writeup 粘贴与提交前最后自检

- [ ] `submission/KAGGLE_WRITEUP.md` 已填入 Live Demo、GitHub 和 Kaggle Notebook 链接；YouTube 演示视频链接已填入（https://youtu.be/f688PP-cl-w）。同时检查并替换视频结尾卡中的占位符。
- [ ] 替换链接后重新统计词数，确认 **不超过 1,500 词**；粘贴到 Kaggle 编辑器后，以页面最终显示的词数为准再核对。
- [ ] 核对强制内容：谁付钱；资金如何到达 PetFinder.my、救助站或独立救助人；哪些支付和赞助环节为模拟；Notebook 中模型如何验证；每 1,000 名月活跃用户每月的托管与推理成本，以及与预期筹款额的对比。
- [ ] 核对成本表未计入项已说明：支付手续费、域名、人工审核和未来服务端成本。
- [ ] 核对五个评分维度均已覆盖：数据科学与建模 30%、影响力与可行性 30%、功能与体验 20%、运营成本与利润空间 10%、报告与演示视频 10%。
- [ ] 核对表中指标与 `modeling/metrics_summary.json` 一致，模拟筹款额仍明确标为假设。
- [ ] 上传媒体库：**封面图、产品截图、不超过 3 分钟的 YouTube 演示视频**。
- [ ] 添加全部公开项目链接：在线 Demo、GitHub 公开仓库；在 Project Files 附加公开 Kaggle Notebook。
- [ ] 检查 Writeup、封面和截图中的第三方素材来源及隐私信息，确保没有密钥、密码或个人信息。若确需向评委提供专用账号，放入单独的私有 Notebook，仅共享给官方指定评委，不要附到 Writeup 上。
- [ ] 预览整篇 Writeup，清除所有残留占位符（搜索 `_URL]`），确认表格和视频显示正常。
- [ ] 用无痕窗口逐一打开全部链接。
- [ ] 在截止前点击 **正式提交**，并确认页面显示已提交。截止前仍可撤回、修改和重新提交。

### 2026-12-30 Kaggle Notebook 第 2 版核验记录
- 公开页状态：`https://www.kaggle.com/code/tengjunliu2026/furpledge-low-cost-on-device-ai-fundraising-model` 已对外公开可访问（HTTP 200），但 **Version 2 运行失败（534.0s）**。
- 失败定位：`In [11]`（即本地 Cell 16）报错 `ModuleNotFoundError: No module named 'onnxruntime'`，导致后 7 个单元（照片质量模型、防刷重图基准、后 3 张图和 `photo_model.onnx`/`metrics_summary.json` 导出）未执行。
- 已完成部分验证：前 10 个单元零报错，产出 2 张长滞留模型图表和 `longstay_model.json`（368.13 kB，导出最大误差 `0.0`），云端实跑 compact LightGBM 指标：`ROC-AUC 0.7488`、`PR-AUC 0.5275`、`Brier 0.1697`、`Top-20% Lift 2.0095×`（与本地 0.747/0.530/0.1697/2.03× 高度一致）。
- 本地已修复：`notebooks/furpledge_modeling.ipynb` 的 Cell 16 已加入 `onnx`/`onnxruntime` 缺失自动安装逻辑（仅缺失时 `pip install -q`），待用户确认后即可上传 Kaggle 跑 **Version 3** 跑绿并同步推送 GitHub。

### 2026-12-30 Kaggle Notebook 第 3 版全量跑绿 & 商用无争议模式上线记录
- **Kaggle Notebook Version 3（Public）**：`https://www.kaggle.com/code/tengjunliu2026/furpledge-low-cost-on-device-ai-fundraising-model` 全量 19 个代码单元（共 29 个单元）零报错跑绿（耗时 980.5s / 16m 20s，Internet ON，Public）。
  - 5/5 张内嵌图全部正常渲染；Output 共 12 个文件（5.91 MB），含 `longstay_model.json`（368.13 kB）、`photo_model.onnx`（5.15 MB）、`photo_handcrafted_model.json`（20.03 kB）、`metrics_summary.json` 及 5 张图。
  - 云端实跑指标：Long-Stay compact LightGBM `ROC-AUC 0.7488 / PR-AUC 0.5275 / Brier 0.1697 / Top-20% Lift 2.01×`；MobileNetV3 ONNX `RMSE 19.28 / 12-label AUC 0.845`；商用无争议手工特征模型 `RMSE 20.52 / 12-label AUC 0.737`（Python vs Chrome 最大误差 `6.04e-13`）；防刷重图 `mean TPR 99.9% / FPR 0.006%`。
- **YouTube 自定义封面与简介外链核查**：已查清 Studio 权限要求——自定义封面（`cover-16x9.png`）需开启中级功能（手机短信验证）；简介外链可点击需开启高级功能（中级功能 + 视频自拍验证/有效证件/频道历史三选一）。等待用户确认是否推进验证。
