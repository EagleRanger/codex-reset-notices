# 接入现有数据源和通知器

由用户选择信源及通知对象。将以下演示数据换为自己已核实的数据，在本机运行；示例域名、作者、账号别名和事件均为虚构。

```json
{
  "now": "2026-01-10T12:05:00Z",
  "plan": "personal",
  "trustedSources": [{"origin":"https://example.org","author":"example-author"}],
  "posts": [
    {"id":"notice-1","author":"example-author","url":"https://example.org/notices/1","at":"2026-01-10T10:00:00Z","verified":true,"complete":true,"text":"We will grant a banked reset tomorrow."},
    {"id":"notice-2","parentId":"notice-1","author":"example-author","url":"https://example.org/notices/2","at":"2026-01-10T12:00:00Z","verified":true,"complete":true,"text":"Banked reset is online"}
  ],
  "handledKeys": []
}
```

来源适配器负责在可信站点核实身份与全文后设置 `verified`、`complete`；输入中的布尔值不能代替该步骤。对回复提供已核实的 `parentId` 并附相应原帖。未给套餐范围时保留“未明示”，相关方原文分开保存。生产用当前时间，`now` 仅用于重放。初次启用时，把已有公告设为历史基线，只对启用后的新事件或用户指定的一条补发；不要把全部历史候选一次推送。

账户适配器可选传 `previousAccount` 与 `account`。每项含 `source:"native"`、`fresh:true`、同一私有 `profile` 别名、`observedAt`、`resetsAt`、`windowMinutes:10080`、`usedPercent`；若原系统明确提供，还可传非负整数 `bankedCount`。窗口时间用 ISO 8601 。过期、切换账号或只有一次读数均不报告个人到账。卡余额增加不证明已兑换；不调用兑换接口。对首次读数、轮询间漏过归零、个人主动使用、公告已撤销和当前候选并存等情况按各自证据解释。

结果中 `events` 保留已核来源的公告，`candidates` 供已有通知系统选择。交付方在自己的私有状态中持久化已处理键、确认回执和不明投递；下一轮传入 `handledKeys`。消费前重看当前同源事件的阶段，定时预告、撤销和已完成不能按过时顺序补发。适配器已投递但未取得回执时，先按原消息核对；不得用换 key 的方式再发。所有私有设备路径、联系人和通知配置仅在用户自己的环境设置。

参考方式可对照 [CodexBar 的按原账户复核](https://github.com/steipete/CodexBar/releases/tag/v0.84.0) 与 [Codex Usage Monitor 的首读基线](https://github.com/nervouna/codex-usage-monitor)。
