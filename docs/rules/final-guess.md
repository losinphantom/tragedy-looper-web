# 最终猜测

| 规则 | 线上执行 |
| --- | --- |
| [Z-Man 基础规则 §3-1，第 18 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=18) | 失败后的时间裂隙中，可由所有主角同意放弃剩余轮回；只要尚未全员同意，就可撤回。入场即不可返回普通轮回。 |
| [Z-Man 基础规则 §VI，第 27 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=27) | 角色复活并回到初始地点，全场角色及地点指示物清空，Ex 槽归零；下一名角色的猜测由玩家在看到上一项判定后手动提交。猜错即结束。 |
| First Steps；[Last Liar，第 3 页](https://tesera.ru/images/items/2034080/Last%20Liar%20Rulebook.pdf#page=3) | First Steps 没有最终猜测；Last Liar 有最终猜测，但不可主动提前进入。两者不显示提前进入入口。 |
| [Rei / Another Horizon Revised 双身份，第 3 页](https://tesera.ru/images/items/2034079/Another%20Horizon%20Rulebook.pdf#page=3) | 双身份必须两面都猜对。所有角色使用相同的两栏表单；认为某角色的身份不随世界变化时，两栏填同一身份。表单和校验不根据秘密身份变化。 |

回归：`packages/game-logic/src/runtime/finalGuess.test.ts` 使用多个客户端验证提前结束、撤回同意、最后一轮进入时的重置、部分猜测后重连、胜负及 Rei 单／双身份的统一输入。测试使用局部构造的盘面，不代表完整剧本验收。
