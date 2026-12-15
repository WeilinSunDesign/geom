# 看看 Kankan · 赛博风水顾问

React + Vite 房间布局工具。聊天和布局分析默认通过服务端调用 OpenAI Responses API。

当前界面支持家具拖拽、尺寸调整、门窗、方向设置、保存布局和中英文聊天。后端保留了万相生图接口，但当前界面没有照片上传或生图按钮。

聊天角色与回答范围由服务端固定：感情、事业、睡眠等问题只从风水和空间布局角度回应；仅有生日时不编造性格或命运预测。房间布局、语言和出生年份作为用户资料传入，网页提交的 `system` 文本不会覆盖服务端规则。明显不含风水或空间内容的模型回复会被拦截并要求重试；启用提问额度后，此类失败会退回次数。

## 配置 OpenAI API Key

1. 在 [OpenAI 平台](https://platform.openai.com/api-keys)创建项目 API Key，并确认 API 项目有可用额度。ChatGPT 订阅与 API 用量分别计费。
2. 在包含 `package.json` 的内层 `fengshui-app` 文件夹创建 `.env.local`；已有文件时直接编辑，避免覆盖。

   ```dotenv
   OPENAI_API_KEY=在这里填入你自己的OpenAI密钥
   OPENAI_CHAT_MODEL=gpt-6-luna
   ```

3. 保存后重启开发服务。密钥只在服务端读取，`.env.local` 已被 Git 忽略，不能加 `VITE_` 前缀或放入前端代码。默认模型是低成本的 `gpt-6-luna`；如项目无法使用它，可修改 `OPENAI_CHAT_MODEL`。

聊天请求从 Netlify 服务端发往 OpenAI，浏览器只访问本站的 `/api/messages`。如需临时切回原来的百炼聊天路径，可在服务端设置 `AI_CHAT_PROVIDER=dashscope` 与 `DASHSCOPE_API_KEY`。现有图片接口继续使用百炼密钥，当前网页没有调用它。

## Cloudflare Workers AI 免费额度方案（待开通账号）

聊天服务也支持 Cloudflare 托管的开放权重 Qwen 模型。在服务端设置以下变量并重新部署后才会切换；当前线上仍使用 OpenAI。

```dotenv
AI_CHAT_PROVIDER=cloudflare
CLOUDFLARE_ACCOUNT_ID=你的Cloudflare账号ID
CLOUDFLARE_API_TOKEN=你的WorkersAI专用Token
CLOUDFLARE_CHAT_MODEL=@cf/qwen/qwen3.8-27b
```

在 [Cloudflare Workers AI 控制台](https://dash.cloudflare.com/?to=/:account/ai/workers-ai) 的 **Use REST API** 页面创建 Workers AI API Token 并取得 Account ID，Token 只保存在 Netlify 服务端环境变量。Cloudflare Workers Free 每天提供 10,000 Neurons 免费额度，耗尽后请求失败；升级 Workers Paid 后超额使用会计费。[开通说明](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) · [额度说明](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## 内测提问额度

设置 `KANKAN_ACCESS_ENABLED=true` 后，Netlify Identity 邮箱验证账号每人有 3 次免费提问；一次性内测试用码可兑换 20 次额外提问。模型成功回复才扣一次，调用失败会退回。试用码只保存 SHA-256 哈希，不能重复兑换；并发请求使用数据库事务锁住同一用户的额度记录。

启用前须在项目中开启 **Identity**、保持邮箱验证开启，并创建 **Netlify Database**。数据库迁移位于 `netlify/database/migrations/`。在数据库可用后，由站长运行 `npm run codes -- 10` 生成 10 个一次性试用码；原码只在命令输出中出现一次，请私下分发。Netlify Database 会消耗免费套餐的计算和带宽 credits；免费套餐有月度硬上限。[Identity 说明](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/get-started/) · [Database 计费](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/)

当前线上尚未开启额度开关；在身份验证和数据库完成配置、且 Cloudflare API 可用后，再将 `KANKAN_ACCESS_ENABLED=true` 与 `AI_CHAT_PROVIDER=cloudflare` 设为 Netlify 生产环境变量并重新部署。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```powershell
cd F:\SWL\fengshui-app\fengshui-app
npm install
npm run dev
```

打开终端显示的本地地址，默认是 `http://localhost:5173`。一个命令同时提供网页和 `/api`，无需另外启动后端。

先点击“保存布局”，再点击“帮我全面分析我的房间”。尚未配置密钥时，界面会显示明确提示，房间编辑仍可使用。

```powershell
npm test
npm run build
npm run preview
```

`preview` 也会提供本地 API；单独部署 `dist/` 静态文件不会自动部署 AI 接口。`npm run server` 可单独启动 API 服务，默认端口 3001，可通过 `PORT` 修改。

## 当前线上部署：Netlify

- 网站：[kankan-fs.netlify.app](https://kankan-fs.netlify.app/)，项目：[Netlify 控制台](https://app.netlify.com/projects/kankan-fs)。`kankan.netlify.app` 已被占用，因此使用简短的 `kankan-fs`。
- Netlify Free 提供免费的 `netlify.app` 子域名，不需要购买域名。本站使用境外托管节点，不走中国大陆节点，因此不需要为这个子域名办理 ICP 备案；不同大陆网络的访问速度和可用性仍需实测。
- 免费套餐有月度额度上限，耗尽后站点可能暂停。OpenAI API 与 Netlify 托管分别计费，聊天功能需要自己的 OpenAI Key 和可用额度。公开聊天接口会产生 API 费用。可在 OpenAI 项目的 **Limits** 中设置月度用量限额并开启 **Enforce a hard limit**；单独的预算提醒不会阻止继续调用，硬限额生效也可能略有延迟。[官方说明](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
- 网页和 `netlify/functions/` 中的服务端函数一起部署；只上传 `dist/` 静态文件会使 `/api/messages` 不可用。

打开 Netlify 项目的 **Project configuration → Environment variables**，新增 `OPENAI_API_KEY`，作用范围选择 Production。然后在 **Deploys** 里重新部署，或在项目目录运行下面的命令。不要把 Key 写进前端源码、提交到 Git，或发到聊天里。

```powershell
npm run build
netlify deploy --site b9da7bc3-d93c-4bd0-bd10-c5c531140293 --prod --no-build --dir dist --functions netlify/functions
```

如未安装 Netlify CLI，可先从 npm 官方源安装并运行 `netlify login`。部署后检查首页与 `POST /api/messages`。若线上尚未配置 OpenAI Key，API 会返回 `AI_NOT_CONFIGURED`；房间编辑可以正常使用。

旧的 Vercel 和腾讯 EdgeOne 入口仍保留在代码中，但当前公开网址是 Netlify。EdgeOne 免费项目的默认域名从中国大陆访问受限，需要自有域名才能作为长期入口。

## API 与排错

- `POST /api/messages`：`{ context: { language: "zh" | "en", room, birthYear, storey }, messages: [{ role, content }], max_tokens }`。`storey` 是布局图旁填写的楼层；风水角色与模型在服务端配置，返回 `{ content: [{ type: "text", text }] }`。当前仅支持文本对话。
- `POST /api/generate-image`：`{ prompt, size? }`。使用 `wan2.6-t2i`，每次生成一张图片，返回 `{ data: [{ url }] }`。默认尺寸 `1280*1280`；兼容旧的 `1024x1024`、`1792x1024`、`1024x1792` 输入并映射到万相支持的尺寸。[万相 API 文档](https://help.aliyun.com/zh/model-studio/text-to-image-v2-api-reference)
- `AI_NOT_CONFIGURED`：缺少密钥，设置环境变量后重启或重新部署。
- `AI_KEY_INVALID`：检查 OpenAI API 密钥和所属项目。
- `AI_BALANCE_LOW`：检查 OpenAI API 项目余额和可用额度。
- `AI_MODEL_UNAVAILABLE`：检查所选 OpenAI 模型和项目访问权限。
- `AI_RATE_LIMITED` / `AI_TIMEOUT`：稍后重试。

图片链接为临时地址，按官方说明有效期为 24 小时。测试使用模拟响应，不消耗 API 额度；实际在线效果需配置真实密钥后确认。
