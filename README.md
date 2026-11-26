# Codex 重置提醒 Skill

把公开重置公告和账户观测分开核对：重置卡预告、陆续发放、已发放，与本人卡余额、周额度窗口不是一回事。支持套餐过滤和通知去重，避免把 Business 专属消息当成个人账户到账。

## 使用

- 需要 Node.js 22 或更新版本，不需要安装额外 npm 包。
- 把 ZIP 解压，将 `codex-reset-notices` 文件夹交给支持 Skill 的助手，先读 [SKILL.md](SKILL.md)。
- 准备自己核实过的公告或账户观测 JSON，运行 `node scripts/assess-reset.mjs input.json`；也支持标准输入。字段和合成例子见 [数据源与通知适配说明](references/adapters.md)。
- 运行 `node --test scripts/assess-reset.test.mjs` 可以离线验证。接到真实系统后，仍须分别验证信息发现、判定、显示和实际送达。

脚本只根据本地输入输出结构化事件和通知候选。不采集公告、不登录账号、不兑换重置卡、不发送消息，也不包含桌面窗口或手机发送器。需要通知时，由使用者自行连接已授权的发送端。

## 相关项目与许可

这个 Skill 与 [Codex 重置追踪与提醒窗口](https://github.com/EagleRanger/codex-reset-monitor) 独立发布。参考思路见适配说明。本仓库暂未另行声明开源许可证。
