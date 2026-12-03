# 剧本百科、阅读器与剧本资料恢复

仓库里有两套入口；缺的是批量剧本数据，并不是要重写百科。

| 入口 | 读取什么 |
| --- | --- |
| [大厅「剧本百科」](../../apps/tl-simulator/src/components/Lobby.tsx) | [百科弹窗](../../apps/tl-simulator/src/components/ScriptEncyclopediaModal.tsx)从[游戏注册表](../../packages/domain/src/modules/scripts.module.ts)按标题、编号、模组查询。它和游戏选剧本共用数据。 |
| [独立剧本阅读／编辑器](../../apps/script-reader/index.html) | [本地服务](../../apps/script-reader/server.js)发现 `docs/game-knowledge/scripts/scripts-collection*.json`，也可以读取同目录的枚举映射。它不等于游戏已经能加载、执行这些剧本。 |

手写的《传统合奏谋杀》有可核实的出处：当前实现对应 BakaFire 剧本设计手册中的平衡修订前稿，而非最终卡。见[版本核对（有剧透）](traditional-ensemble-murder.md)。

## 原电脑或备份里要找什么

1. **优先找原版三份 JSON。** 完整路径为 `docs/game-knowledge/scripts/`，文件名是 `scripts-collection-1.json`、`scripts-collection-2.json`、`scripts-collection-en.json`。保留原文件、来源和日期，先在本地副本核验；不要用空数组伪装成已恢复。
2. **再找 `docs/真剧本全集/` 和 `docs/game-knowledge/scripts/enum-mapping.json`。** [原转换器](../../scripts/convert-zhenjubenquanji.cjs)按子目录读取 TXT，产出 `scripts-collection-zj-official.json`、`scripts-collection-zj-legacy.json`、`scripts-collection-zj-custom.json`。这些文件名匹配独立阅读器的发现规则，**不匹配游戏注册表的三条固定导入**。不要改名冒充原库。若只有文本，也可以先恢复阅读器里的资料，再单独对齐游戏导入。
3. **选少量剧本校验后再扩展。** 核对来源、模组、登场角色、身份、事件、当事人及特别规则。先验证阅读器条目，再核对游戏加载、剧作家视图与主角视图。项目同名教程不是官方剧本，不能用它替代官方场景验收。

**日期型登场。** 若剧本版本明确规定转校生在每轮第几天登场，给她的角色条目填写 `appearsOnDay`（从 1 开始，不得超过单轮天数）。它与「第几个轮回起出现」的 `appearsFromLoop` 不同。导入器只采用显式字段，不从备注猜测日期；恢复旧语料后仍需核对对应版本。

## 哪些不能直接上线

原转换器同时处理标成「公开」和「非公开」的目录，去重时优先保留非公开版本。同一个输出可混合两类内容；转换报告也记录原文件路径。原始 TXT 和转换产物只留在本地工作副本，不推公开仓库，也不接入面向公众的浏览器构建。忽略规则只是防止误提交，不是访问控制。

大厅百科的入口提示只能防止误点剧透，不保护打包到客户端里的角色身份或当事人数据。发布前须确认再发布权限，区分可公开的剧本介绍与需要权限的完整内容；包含混合语料的独立编辑器也不部署对外。

目前没有在可访问的公开分支或云端工作区找到原始语料、枚举映射或完整批量 JSON。这份说明不包含剧本内容。
