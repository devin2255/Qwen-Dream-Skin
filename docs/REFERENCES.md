# 对照代码

本仓库 **不 fork** Codex-Dream-Skin。对照实现放在隔壁目录，只读参考，不要把那边的 Codex / WorkBuddy 选择器拷进本仓当生产代码。

| 目录 | 来源 | 看什么 |
|---|---|---|
| `D:\Vibe_Coding\Codex-Dream-Skin` | [Fei-Away/Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin)（MIT） | 主题 zip 契约、托盘、安全边界 |
| `D:\Vibe_Coding\WorkBuddy-Dream-Skin` | [zhouwei713/WorkBuddy-Dream-Skin](https://github.com/zhouwei713/WorkBuddy-Dream-Skin)（MIT） | watch 循环；启动器：关无调试口旧进程 → 带端口拉起 → 注入器 |

千问办公适配层（进程发现、启动规划、target 过滤、DOM 探针、CSS）写在本仓 `lib/`。不要把 WorkBuddy / Codex 的 exe 发现和选择器拷进来。
