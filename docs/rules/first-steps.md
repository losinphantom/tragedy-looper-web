# First Steps 规则核对与剧本来源

这不是规则书，也不是全部规则已验证的声明。对照版本为 Z-Man 英文基础版；不同出版版本和社区剧本应分别标记，不能仅凭同名合并。

## 剧本与资料

- 大厅已有剧本百科，仓库也有独立阅读／编辑器。两者读取的数据不同，见[剧本恢复清单](script-corpus.md)。
- 项目教程 [The First Script](../../packages/domain/src/data/scripts/firstSteps/firstScript.ts) 的注册 ID 是 `first_steps_sample`。它与 [BakaFire 的官方同名剧本（有剧透）][first] 不是同一份。项目的 [教程联机回归](../../packages/game-logic/src/runtime/tutorialMatch.test.ts) 验证前者；官方版的本地整局验收另见下文。
- [Prevailing Secrecy（有剧透）][second] 是 Z-Man 基础版第二个 First Steps 剧本；作为下一份规则对照样本，不是已有的手写内置剧本。项目另一份手写剧本《传统合奏谋杀》对应 BakaFire 手册的平衡修订前稿，见[版本核对（有剧透）](traditional-ensemble-murder.md)。
- [剧本注册表](../../packages/domain/src/modules/scripts.module.ts) 引用两份中文、一份英文批量数据，注释记载批量 305 份、手写 2 份。当前分支未提交 `docs/game-knowledge/scripts/` 下这三份集合和枚举映射；不能把注释的 307 份当作公开分支的可用剧本数。优先从原始工作副本或备份恢复；正式恢复前不要提交空集合冒充原数据。
- [社区剧本目录（有剧透）][catalog] 可供查找；其 [JSON 格式][schema] 与本项目的 [导入转换器](../../packages/domain/src/modules/scriptConverter.ts) 不是一套。若需要转换，先确认来源和再发布许可，再用少量剧本验证模组、特殊规则、角色与犯人映射，不直接覆盖原数据文件。

## 已有回归与下一步

| 规则点 | 已确认的预期行为 | 自动化证据与还没验证的范围 |
| --- | --- | --- |
| 事件触发与执行 | 谋杀条件满足但没有合法目标时，仍记录事件发生；不凭空生成目标。Increasing Unease 的两部分应由不同人物承受；没有合法第二人时可只执行第一部分。 | [教程联机回归](../../packages/game-logic/src/runtime/tutorialMatch.test.ts)覆盖无目标谋杀；[事件目标验证](../../packages/game-logic/src/runtime/runtimeLegality.test.ts)覆盖 Increasing Unease。此处覆盖的是规则片段。 |
| 两人、三人主角牌组 | 每副物理牌组独立计算出牌与限用；两人局由一位主角操作三副，三人局第三副由当日队长操作。见[规则书双人／三人变体][players]。 | [两人教程对局](../../packages/game-logic/src/runtime/tutorialMatch.test.ts)与[三人平行／顺序出牌](../../packages/game-logic/src/runtime/threePlayerMatch.test.ts)。不是浏览器操作验收。 |
| 流言四起 | 剧作家能力阶段可选任一地点放置 1 枚密谋；每轮一次，跳过不消耗。主角看到地点标记变化，不收到阴谋名。见[官方规则第 31 页][rumor]。 | [教程双客户端回归](../../packages/game-logic/src/runtime/tutorialMatch.test.ts)覆盖跳过后隔天使用、无效目标、轮内限用、换轮恢复和信息可见性。 |
| 巫女与巫师（奇异神话） | 巫女的 3 友好只在神社可用；零密谋仍可合法发动。巫师在合法结算后公开身份，之后由队长决定是否增加 1 Ex。见[官方《Cosmic Evil》第 16 页][spellcaster]。 | [三客户端联机回归](../../packages/game-logic/src/runtime/spellcasterGoodwill.test.ts)比较医院与神社、巫师与普通身份、公开前视图、重连及队长增加／不增加。 |
| 男女学生的 2 友好能力 | 只可选择同区另一名学生，移除其 1 枚不安；无不安的合法目标结算为无变化。见[官方速查][doctor]和[官方补充说明][student]。 | [双客户端回归](../../packages/game-logic/src/runtime/studentGoodwill.test.ts)验证男女学生、零不安、无同区学生及成年犯人的触发门槛。 |
| 转校生登场 | 按[出版方速查][transfer-arrival]，显式填入登场日的转校生每轮在该天早上进入学校，不带指示物；此前不能成为出牌目标，也不能触发不在场当事人的事件。没有日期资料的旧剧本不猜测登场日。 | [双客户端两轮回归](../../packages/game-logic/src/runtime/transferStudentArrival.test.ts)覆盖早一天不可出牌／触发事件、按时登场、身份保密和换轮重新登场。 |
| 转校生的 2 友好能力 | 可以指定同区另一位活人。目标有密谋时，将该角色的 1 枚密谋换成 1 枚友好；零密谋也能合法发动，但不增加友好，不能换目标。见[作者答复的 FAQ 存档][transfer]。 | [双客户端回归](../../packages/game-logic/src/runtime/transferStudentGoodwill.test.ts)覆盖精准转换、零密谋不换目标、无同区活人不可发动，以及零效果仍触发巫师结算后续。 |
| 医生的 2 友好能力 | 宣告时选择同区另一名活人和加／减 1 不安；目标没有不安时，移除不会改动其他角色或反而加不安。见[官方速查][doctor]。 | [双客户端回归](../../packages/game-logic/src/runtime/doctorGoodwill.test.ts)覆盖选择、空目标、零不安、跨区无效目标以及 Rei 的剧作家借用。 |
| 医生的 3 友好能力与「失踪」 | 解除住院患者当轮的地点限制；事件与行动牌按同一规则判断。被拒绝或开新一轮后，不会继续解除。见[官方角色速查](https://tesera.ru/images/items/1238711/en-tragedy-looper-ce-summary-sheet-v3.pdf#page=2)与[事件规则][fs-incidents]。 | [双客户端回归](../../packages/game-logic/src/runtime/doctorPatientIncident.test.ts)：医生能力生效后可选学校，密谋只加在学校；包含重连、拒绝以及下轮回医院并恢复限制。 |
| 「失踪」原地结算 | 当事人停在原区域时，公开地点增加 1 密谋，不宣布角色移动；实际移动仍公开。见[BakaFire 答复存档][missing-person-stay]。 | [联机回归](../../packages/game-logic/src/runtime/missingPersonPrivacy.test.ts)分别验证 First Steps 和 Basic Tragedy X：两位同区当事人的主角视图、日志和重连完全一致，真实移动仍显示。 |
| 班长的 2 友好能力（基础悲剧） | 每轮一次，从当前队长控制的牌组里选一张已用的限定行动牌，归还原牌组；不能代选，也不能回收另一位主角的个人牌。参见[班长速查][class-rep]和[规则书行动牌结算][used-cards]。 | [两人、三人与 Rei 联机回归](../../packages/game-logic/src/runtime/classRepGoodwill.test.ts)覆盖同名牌独立、无合法牌、共享牌组交接后再出牌及 Rei 的世界移动标记。 |
| 刑警护卫 | 5 友好能力可选同区活人，也可选刑警自己。护卫只替实际持有者抵消一次死亡。Rei 的提线木偶例外时序见 [Observer’s Handbook Q12][guard]：抵消死亡仍会触发世界移动。 | [双客户端回归](../../packages/game-logic/src/runtime/policeGuard.test.ts)覆盖护卫自己／同区角色、拒绝跨区目标、以及 Rei 的护卫消耗与世界移动。 |
| 夜间能力顺序 | 先结算强制能力，再按结算后的状态提供可选能力。杀人狂只计算同区其他活人；被杀角色不能继续发动普通夜间能力。见[官方时序][priority]与[杀人狂条款][friend]。 | [双客户端回归](../../packages/game-logic/src/runtime/nightOrder.test.ts)覆盖尸体不占邻居名额、两名活邻居、护卫、关键人物死亡与可选能力的重新计算。First Steps 自动模式入夜即结算此项强制能力，未留下公开效果时的视图与无此身份一致，重连也一致。手动模式及其他模块不变。 |
| 隐藏夜间能力 | 可选能力不发动时，主角不能从额外的公开操作、视图、日志得知有隐藏能力可选。要另看真正发动后应公开的效果；不能隐藏公共结果。 | [联机视图、日志及重连回归](../../packages/game-logic/src/runtime/nightPrivacy.test.ts)。不保证玩家无法从真人思考时长推断。 |
| 邪教徒 | 剧作家可选是否发动；按移动结算后所在区域影响该地点和同区符合条件的角色。见[规则书身份说明][cultist]。 | [双客户端范围及隐藏信息回归](../../packages/game-logic/src/runtime/cultistCardResolve.test.ts)。 |
| 官方第一剧本 | 需要分别核对夜间身份自动/可选能力、事件结果、即时败北与轮回结束判定。以 [官方场景及胜利路径（有剧透）][first] 为预期来源。 | 三轮四天版已用临时本地条目走通主角获胜、首轮败北后反胜、三轮用尽败北；见下文。 |
| 轮回开始／结束 | 手动模式也先结算强制规则，再判胜负。守护此地的学校密谋达到 2 枚时判本轮失败；死亡的亲友要公开身份，下轮复活后获得 1 友好。见[官方规则第 31 页][rumor]和[第 33 页][friend]。 | [双客户端测试](../../packages/game-logic/src/runtime/loopBoundary.test.ts)：学校 1／2 枚、亲友存活／死亡，覆盖私下确认原因以及下轮友好。 |
| 官方第二剧本 | 地点标记与角色标记不可混算；医院事件按医院地点密谋结算，远距离杀人按角色密谋筛选。参见[官方场景（有剧透）][second]。 | 四轮五天版已在临时本地房间跑完整局；验收范围见下文。 |

[败北条件实现说明](../../packages/game-logic/src/LOSS_CONDITIONS_README.md) 可作定位入口，不代替正式规则和在线对局验证。新增回归最好写清：官方版次与页码、最小开局状态、谁可以做什么、结果、双方各能看见什么。

[missing-person-stay]: https://w.atwiki.jp/rooper/pages/17.html
[fs-incidents]: https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=34
[first]: https://images-cdn.zmangames.com/us-east-1/filer_public/d2/1b/d21bf5e1-0661-4d8d-aa02-369b4204b7db/en-tragedylooper-masterbook_lowrez.pdf#page=17
[second]: https://images-cdn.zmangames.com/us-east-1/filer_public/d2/1b/d21bf5e1-0661-4d8d-aa02-369b4204b7db/en-tragedylooper-masterbook_lowrez.pdf#page=21
[players]: https://images.zmangames.com/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=41
[cultist]: https://images.zmangames.com/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=32
[catalog]: https://tragedy-looper.github.io/script/
[schema]: https://github.com/Tragedy-Looper/tragedy-looper.github.io#how-to-add-new-content
[rumor]: https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=31
[friend]: https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=33
[priority]: https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=23
[guard]: https://tesera.ru/images/items/2034082/Observer%27s%20Handbook.pdf#page=17
[doctor]: https://images-cdn.zmangames.com/us-east-1/filer_public/e8/94/e894f8fb-cc64-4bcb-81da-dbd244f87420/en-looper-summary.pdf#page=1
[student]: https://images.zmangames.com/filer_public/62/f6/62f6950c-3b2d-4f43-a107-374e61302025/zm7472_tragedy_looper_cosmic_evil_rules.pdf#page=16

[class-rep]: https://images-cdn.zmangames.com/us-east-1/filer_public/e8/94/e894f8fb-cc64-4bcb-81da-dbd244f87420/en-looper-summary.pdf#page=2
[used-cards]: https://images.zmangames.com/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=22
[spellcaster]: https://images.zmangames.com/filer_public/62/f6/62f6950c-3b2d-4f43-a107-374e61302025/zm7472_tragedy_looper_cosmic_evil_rules.pdf#page=16
[transfer]: https://w.atwiki.jp/rooper/pages/15.html
[transfer-arrival]: https://images-cdn.zmangames.com/us-east-1/filer_public/cc/e2/cce2a195-8ca9-46ff-a949-5d5d225b8eaf/en-tragedy-looper-ce-summary-sheet-v3.pdf#page=1

### 单一无选择事件：官方首剧本的第 3 天

以 [Z-Man 剧作家手册，第 18–19 页（剧透）](https://images-cdn.zmangames.com/us-east-1/filer_public/d2/1b/d21bf5e1-0661-4d8d-aa02-369b4204b7db/en-tragedylooper-masterbook_lowrez.pdf#page=18)和[规则书，第 25 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=25)为依据：

- 自动模式下，First Steps 当天只安排自杀事件时，进入事件阶段便由引擎判定。官方首剧本第 3 天的少女有 3 枚不安时会死亡并结束当前轮回；只有 2 枚时则不发生事件。两种结果都无需剧作家确认。
- 公开流程根据公开日程决定是否自动处理，不因隐藏犯人而加一道等待。未发生的具体原因只给剧作家；公开结果与重连一致。
- 第 2 天谋杀仍由剧作家裁定，触发时仍要指定合法受害者。First Steps 自动模式当天只有这一件谋杀时，无论发生与否，完成裁定直接进入夜间，不再加一次「确认事件完成」。手动模式、同日多个事件和其他模块不变。[双客户端回归](../../packages/game-logic/src/runtime/firstScriptIncidentAutomation.test.ts)使用独立事件阶段局面，验证两种裁定、错误选择、重连与保留手动步骤。

### 官方第一剧本：本地整局验收

用 [Z-Man 基础版剧作家手册第 17–20 页（有剧透）][first] 核对三轮、每轮四天的入门版。不与项目同名教程、Z-Man 的两轮难度或 WizKids 版本混用。将这一个剧本临时接入本地注册表，从选剧本、准备和开始游戏正常进入，不从预设事件局面起跑：

- 首日不干预时，引擎结算夜间强制效果并结束当前轮回。主角看到盘面和结果，不收到隐藏身份或触发原因，重连后可见状态和日志一致。
- 首日用一张移动牌改变结果，可以继续到第四天获胜；也可以首轮败北，在时间裂隙后重新开始并获胜。连续三轮失败则直接判剧作家胜。
- 获胜路线实际执行第二天的事件裁定和目标选择，随后直入夜间；第三天未达门槛的事件由系统处理。其余剧作家和队长的可选动作未穷举。

剧本条目与临时档案只用于本地验收，没有提交、打包公开发放或部署。完整批量剧本尚未恢复，也未做 Android 实机验证。

### 官方第二剧本：本地整局验收

以 [Z-Man 的 Prevailing Secrecy 四轮版（有剧透）][second] 为准。从选本、准备和开局进入两个本地 Chromium 客户端；实际用侧栏选事件目标、提交裁定。对局使用临时注册条目，浏览器测试加快了动画计时，未做正常速度或 Android 验收。

- 第一天的不安扩散必须指定不同角色。角色获得的密谋不会增加医院地点密谋。
- 第三天医院事件触发时，医院有 1 枚地点密谋，医院内关键角色死亡并立即结束本轮。另一路在第五天选中跨地点的关键角色，也立即败北；两条路线均在时间裂隙重连、进入下一轮并获胜。
- 第五天有两位合法受害者时，剧作家仍需选择。选中非关键角色的路线直接进入夜间，主角最后获胜。重连的主角状态和日志一致，不暴露隐藏身份或当事人。
- 只测试了选定路线，未穷举学校密谋及其他出牌路线；剧本数据没有提交或部署。

### 结算动画：翻牌中收到新的联机状态

在已开始翻牌、原队列暂无下一段时，加入「角色增加 1 密谋」和一段后续公告。浏览器挂载真实播放组件并推进计时：翻牌结束仍显示 0；数值结算完成显示 1；公告期间和播放结束后都保持 1。旧版会在翻牌结束先跳到 1，再重复显示为 2。普通挂载和 React StrictMode 分别检查；这次只改播放队列，不改变规则、可见信息、动画时长或界面文案。

同一组第二剧本首日出牌，用两个本地浏览器按正常动画速度对照：原先约 3.1 秒才翻开，首个效果同时出现；现在结算一开始即可见牌面，首个效果约 0.6 秒出现。剧作家实际点到合法事件目标的时间由约 23.4 秒降至 20.0 秒。逐项展示仍保留，两个版本都显示了被抵消的行动、实际位移和数值变化，主角重连后状态和日志一致。这是该首日路线的实测，不是全部游戏节奏或设备验收。

### 项目教程：开启自动结算跑完整局

- First Steps 自动模式下，如果公开版图和使用记录上没有可声明的友好能力，引擎直接进入事件阶段。若存在合法声明，仍由领队决定是否使用及选哪个目标；秘密身份是否拒绝只在声明后裁定。沙盒模式保留原步骤。
- `tutorialMatch.test.ts` 从选本开启自动结算，覆盖项目内置教程的第 4 天获胜与夜间真实选择导致的另一种结局。第 3 天各区最多一名存活者时，谋杀直接结算为发生但无效果，重连后结果一致，主角不收到当事人。
- 第 1 天「不安扩散」也无需手动确认：这条教程路线中四个角色的不安都为 0。它不是全局免确认，见下面的触发与等待规则。
- First Steps 自动模式下，最后一夜正常推进后，若已判定主角获胜，直接公开整局结果，无需剧作家再确认一次。非最终轮败北时直接进入时间裂隙，仍可讨论，由剧作家决定何时开启下一轮；轮回耗尽则直接公开整局败北。夜间可选能力、亲友公开及下轮友好、手动模式的裁定均保留。

### 单一事件的不安扩散、医院与谋杀

- [官方 First Steps 速查表](https://images-cdn.zmangames.com/us-east-1/filer_public/e8/94/e894f8fb-cc64-4bcb-81da-dbd244f87420/en-looper-summary.pdf#page=1)：当天只有医院事件时，自动模式先判是否发生，发生后按医院密谋 0 / 1 / 2+ 结算：计作发生但无效果 / 医院角色死亡 / 主角也立即败北。医院的伤亡按固定顺序公开，不把秘密当事人排在最后。该路径对应 [Prevailing Secrecy（剧透）](https://images-cdn.zmangames.com/us-east-1/filer_public/d2/1b/d21bf5e1-0661-4d8d-aa02-369b4204b7db/en-tragedylooper-masterbook_lowrez.pdf#page=21) 的规则，不代表整剧本已导入。
- 自动模式下，当天只有一件谋杀、不安扩散或远距离杀人，且必要的裁定和选择已经完成、没有后续交互时，直接进入夜间。发生和未发生走同一步；实际需要选择时仍等待剧作家，沙盒和同日多个事件保留确认，已经败北则照常结束轮回。见[触发／未触发的双客户端回归](../../packages/game-logic/src/runtime/firstStepsNoChoiceIncidents.test.ts)，包含重连及裁定前的公开状态比较。
- [官方事件触发条件，第 25 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=25)：First Steps 自动模式下，当天只有「不安扩散」且所有活人都低于各自的不安上限，直接宣布未发生。只要公开盘面有一人达到自己的上限，两种隐藏当事人分配都保留同一等待。若实际发生，剧作家仍须选合法目标，不能把两种指示物放在同一人身上。
- 当天只有谋杀、且每区最多一位存活角色时，不论当事人是谁都不可能选到目标，可以由系统结算。只要公开版图还有同区存活角色，保持相同的等待流程，即使真实当事人落单。手动模式及同日多事件不变。
- 当天只有远距离杀人，公开盘面符合条件的活人只有 0 或 1 位时，由系统裁定；单一目标照常检查护卫及关键人物败北。2 位以上则保留裁定，不因真实当事人不满足触发条件而提前跳过。见[规则书第 34 页](https://images-cdn.zmangames.com/us-east-1/filer_public/bc/e8/bce8e73f-d200-4a9f-be90-b3c59b8bb330/zm7470_tragedy_looper_rules.pdf#page=34)与[双客户端回归](../../packages/game-logic/src/runtime/firstStepsNoChoiceIncidents.test.ts)。这些是规则片段，不是第二篇官方剧本的整局验收。

用两个独立 Chromium 会话连接本地服务器，运行内置教程至第 4 天获胜，全程没有手动事件裁定：第 1 天自动宣布「未发生」；第 3 天直接进入夜晚，事件已经公开且无人死亡。在第 3 天重载主角端，公开状态完全一致。此验证使用项目教程及临时空档案文件，不代表完整剧本集可用。
