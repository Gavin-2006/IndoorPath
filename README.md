# 知楼 IndoorPath

知楼帮助新生和访客在双理楼查找房间、规划跨层路线。下载整个仓库后，保留下面两个同级目录。前端的启动脚本会按相对路径查找后端。

- [IndoorPath](IndoorPath) 包含微信小程序、H5 访客端和 [Vue 管理后台](IndoorPath/admin)。
- [IndoorPath-bac](IndoorPath-bac) 包含 Spring Boot 接口、楼宇数据、路网和数据库迁移脚本。

## 本地试用

准备 Node.js 20 及以上版本、JDK 21 和 Maven 3.9 及以上版本。在仓库根目录打开两个终端。

第一个终端启动后端。默认使用 H2 内存库，重启后恢复初始数据。

```sh
cd IndoorPath-bac
mvn spring-boot:run
```

打开[健康检查](http://127.0.0.1:26122/api/indoorpath/v1/health)，确认返回的 `data.status` 为 `UP`。

第二个终端启动访客端。

```sh
cd IndoorPath
npm ci
npm run dev
```

打开 [H5 访客端](http://127.0.0.1:26120)，选择访客模式，在“房间目录”搜索东6207，再从主入口规划到报告厅的路线。查房和本地规划可直接使用。在线问路还需要 Redis 和服务端模型配置。

## 管理后台和微信小程序

在 `IndoorPath` 目录运行 `npm run dev:admin`，打开[管理后台](http://127.0.0.1:26124)。管理员初始化、MySQL 和在线问路配置见[后端说明](IndoorPath-bac/README.md)。

运行 `npm run dev:mp-weixin` 后，用微信开发者工具导入 `IndoorPath/dist/dev/mp-weixin`。仓库中的微信 AppID 留空，请使用自己的项目配置。本地密钥、数据库密码和管理员初始化码只保存在本机。

## 回归测试

前端安装依赖后，在仓库根目录运行以下命令。

```sh
npm --prefix IndoorPath test
mvn -f IndoorPath-bac/pom.xml verify
```

[前端测试](IndoorPath/tests)覆盖地图同步、导航、漫游和管理后台。[后端测试](IndoorPath-bac/src/test/java/com/indoorpath)覆盖接口、数据迁移、权限和审计。需要复测地图发布与问路联动时，先构建后端，再按[集成测试脚本](IndoorPath/tests/v1-integration.sh)准备 Docker 和本地 Redis 镜像。
