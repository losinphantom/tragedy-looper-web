# 午夜领域：「阴谋活动」

在 [Z-Man 英文版第 8 页](https://tesera.ru/images/items/1237964/zm7471_tragedy_looper_midnight_circle_rules.pdf#page=8) 标为 Conspiracies；日版见 [BakaFire 速查](https://bakafire.main.jp/rooper/sp/pdf/summary_007.pdf#page=1)。

- 比较秘密当事人的密谋数量与其事件门槛，而不是不安数量。既有身份触发特例仍先判定。
- 发生时，剧作家二选一，只提交所选项的目标。连续杀人只能选同区另一名存活角色，无合格目标时仍可发生而无效果。失踪只接收合法目的地，按普通失踪处理移动与地点密谋。
- 原地不报角色移动，只公布事件与地点得到的密谋。实际移动照常公开。普通失踪的原地规则见 [BakaFire 答复存档](https://w.atwiki.jp/rooper/pages/17.html)。
- 两个选项复用普通效果，但「阴谋活动」只登记一次，也只进入一次事件后续时序。主角不提前看到私有触发结果或选择。
- [双客户端回归](../../packages/game-logic/src/runtime/midnightZoneConspiracy.test.ts)使用合成局面，不代表已完整导入或跑完午夜领域官方剧本。

## 「破局」的选择权

[同页的 Breakthrough](https://tesera.ru/images/items/1237964/zm7471_tragedy_looper_midnight_circle_rules.pdf#page=8) 把目标交给当前主角队长。剧作家只裁定发生与否；发生后队长从一名活角色或一块版图移除最多 2 密谋。选择不改变或泄露秘密当事人，也不会再次触发事件。见[联机回归](../../packages/game-logic/src/runtime/midnightZoneBreakthrough.test.ts)。
