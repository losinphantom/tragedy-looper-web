# 最终猜测

| 规则 | 线上执行 |
| --- | --- |
| [Z-Man 基础规则 §3-1，第 18 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=18) | 失败后的时间裂隙中，可由所有主角同意放弃剩余轮回；只要尚未全员同意，就可撤回。入场即不可返回普通轮回。 |
| [Z-Man 基础规则 §VI，第 27 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=27) | 角色复活并回到初始地点，全场角色及地点指示物清空，Ex 槽归零；下一名角色的猜测由玩家在看到上一项判定后手动提交。猜错即结束。 |
| First Steps；[Last Liar，第 3 页](https://tesera.ru/images/items/2034080/Last%20Liar%20Rulebook.pdf#page=3) | First Steps 没有最终猜测；Last Liar 有最终猜测，但不可主动提前进入。两者不显示提前进入入口。 |
| [Rei / Another Horizon Revised 双身份，第 3 页](https://tesera.ru/images/items/2034079/Another%20Horizon%20Rulebook.pdf#page=3) | 双身份必须两面都猜对。所有角色使用相同的两栏表单；认为某角色的身份不随世界变化时，两栏填同一身份。表单和校验不根据秘密身份变化。 |

回归：`packages/game-logic/src/runtime/finalGuess.test.ts` 使用多个客户端验证提前结束、撤回同意、最后一轮进入时的重置、部分猜测后重连、胜负及 Rei 单／双身份的统一输入。测试使用局部构造的盘面，不代表完整剧本验收。

## 剧本指定的最后登场

[《Cosmic Evil》剧本手册第 12 页（剧透）](https://images-cdn.zmangames.com/us-east-1/filer_public/fc/29/fc2954ec-993e-4388-9b58-3d33b173cb46/en-tragedy-looper-ce-masterbook.pdf#page=12) 的 *Cosmic Insignificance* 单独规定：一位原定第 5 轮回登场的角色，即使「发狂」让正常轮回提前结束，也要在最终猜测开始时上版图。这是剧本例外，不是所有延迟登场角色的规则。

- 剧本导入保留 `appearsFromLoop`（普通轮回登场时间）和显式的 `appearsInFinalGuess: true`（最终猜测登场），不从自由文本或剧本名推断。完整档案恢复时，要给该剧本的对应角色补录这两项。
- 没到登场时间的角色不进大厅或普通版图；未开始的轮回不会因为提前进入最终猜测而被视为已开始。已进行轮回内的按日登场规则不受影响。
- 回归从真实选本和大厅投影开始，使用简化剧本验证第 4 轮回的「发现 → 发狂 → 最终猜测」、重连、胜负，以及不带例外的对照。没有导入完整官方剧本。
