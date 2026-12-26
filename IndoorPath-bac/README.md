# 知楼 Spring 后端

后端采用 Java 21、Spring Boot 4.2、Spring MVC、Spring Security 和 Spring JDBC。先用一个应用维护楼宇数据，后续按目录、路网、采集与发布拆包。访客问路由 Spring 直接处理，旧 Node 服务仅留作真机验收前的兼容备份。

服务状态检查使用 `GET /api/indoorpath/v1/health`。服务执行一次数据库查询，成功返回 200 和 `data.status = UP`，数据库不可用时返回 503。测试用的控制器只在 `src/test` 下，打包时不会带入。

## 从 IndoorPath-bac 根目录启动

已有构建产物时直接运行第一条命令。开发时也可以用 Maven 从源码启动，两种方式选一种。

```sh
java -jar target/indoorpath-api.jar
mvn -f pom.xml spring-boot:run
```

首次构建或修改 Java 代码后，使用 JDK 21 和 Maven 3.9+ 执行以下命令。首次解析依赖需要可用的 Maven 仓库。

```sh
mvn -f pom.xml clean verify
node tests/backend-smoke.mjs
```

第二条命令需要 Node.js 20+。它单独启动一个使用 H2 的本机进程，检查 HTTP 响应、请求编号、接口文档和访问控制后退出。只验证打包和迁移时，可以使用 `java -jar target/indoorpath-api.jar --spring.main.web-application-type=none`，命令结束后内存数据随之清空。

| 服务       | 本地地址                                          | 用途                                                          |
| ---------- | ------------------------------------------------- | ------------------------------------------------------------- |
| H5         | `http://127.0.0.1:26120`                          | 重启 Vite 后，访问 `/api/indoorpath/v1/health` 可检查开发代理 |
| AI 问路 | `http://127.0.0.1:26122/api/indoorpath/assistant` | Spring 直连 DeepSeek，返回 NDJSON |
| Spring     | `http://127.0.0.1:26122/api/indoorpath/v1/health` | 检查应用与数据库                                              |
| Swagger UI | `http://127.0.0.1:26122/swagger-ui/index.html`    | 仅在 local 环境开放，OpenAPI JSON 位于 `/v3/api-docs`         |

`SERVER_ADDRESS` 默认是 `127.0.0.1`，`SERVER_PORT` 默认是 `26122`。修改端口时同步修改前端 `../IndoorPath/vite.config.js` 中的代理目标。微信真机不经过 Vite，正式接入需配置 HTTPS 域名。

## 数据库与环境

默认 `local` 使用 H2 内存库，兼容模式为 MySQL。重启后会重新执行 Flyway 脚本。V1 只创建变更审计表，后续脚本放在 `src/main/resources/db/migration`。脚本一旦投入使用，改动另写新版本。模板与测试均不包含采集原件。

### 本机现有 MySQL 8.0 容器

开发机使用 Docker 中的 `mysql`，地址为 `127.0.0.1:3306`，库名为 `indoorpath`。已有独立账号，凭据只在本机的 `config/application-mysql.properties` 中。不要重新执行初始化脚本。后端根目录启动命令如下。

```sh
java -jar target/indoorpath-api.jar --spring.profiles.active=local,mysql --spring.config.additional-location=file:./config/application-mysql.properties
```

前端目录也可用 `npm run start:backend:mysql`。启动后 Flyway 会比对已执行的版本。V2 建立业务表，V3 导入首个快照和静态资源清单。新建环境使用空库时也会执行 V3。请勿把本地快照直接当成其他楼宇的正式数据。

`building` 标识楼宇，`catalog_revision` 保存版本，`active_catalog` 指向当前快照。读取房间、节点、设施和边时须限定同一 `snapshot_id` 和 `floor_no`。双理楼初始版本为 `shuangli-v1`。禁用楼梯入口仍可作为走廊途经节点，不能选作起点或跨层连接。按 `sort_no`、`edge_no` 或 `start_order` 还原原始顺序，避免等长路线不一致。

```sql
SELECT f.floor_no, f.navigable, COUNT(r.room_id) AS places
FROM active_catalog a JOIN floor_plan f ON a.snapshot_id=f.snapshot_id
LEFT JOIN room r ON f.snapshot_id=r.snapshot_id AND f.floor_no=r.floor_no
WHERE a.building_id='shuangli'
GROUP BY f.floor_no, f.navigable ORDER BY f.floor_no;
```

### OSS 资源

`static_asset` 记录源路径、文件大小、SHA-256 和对象名。只有上传并下载校验成功才写入桶名、地域和上传时间。脚本只允许 `../IndoorPath/src/static/guide` 下的 arrival.svg、door.svg、mark.svg。原始照片、采集样本和配置文件不在上传范围内。前端保留离线资源。

在独立 Python 环境中安装依赖。先执行清单校验，再由部署环境提供 `OSS_BUCKET`、`OSS_REGION`、`OSS_ACCESS_KEY_ID` 和 `OSS_ACCESS_KEY_SECRET`。地域使用 `cn-guangzhou` 这样的格式。不要将密钥写入前端或提交到仓库。

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/sync-assets.py
python3 scripts/sync-assets.py --apply
```

### 可选的独立 MySQL 8.4 测试环境

需要保留开发数据时，在后端根目录使用 Docker Compose 启动 MySQL 8.4。第一次先设置两个不同的本地密码，后续复用同一个 `.env`。不要把正式库的凭据写进这里。

```sh
test -f .env || cp .env.example .env
# 填写 .env 中的两项本地密码后继续
docker compose -f compose.yaml --env-file .env up -d --wait
```

在同一个终端执行下列命令。只在本次启动时把本地数据库密码传给 Spring。

```sh
(
  . ./.env
  SPRING_DATASOURCE_URL='jdbc:mysql://127.0.0.1:26123/indoorpath_dev?connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true' \
  SPRING_DATASOURCE_USERNAME=indoorpath_dev \
  SPRING_DATASOURCE_PASSWORD="$INDOORPATH_LOCAL_DB_PASSWORD" \
  java -jar target/indoorpath-api.jar
)
```

停止容器用 `docker compose -f compose.yaml --env-file .env stop`。容器数据保存在命名卷中。

### 正式环境

部署程序通过环境变量注入配置，数据库使用专用的空库或已由本项目迁移过的库。启动阶段会校验并执行 Flyway 脚本。单独提供公网 HTTPS 和入口限流。Spring 服务不读取前端的 `.env.local`。

| 变量                                               | 取值或说明                                                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `SPRING_PROFILES_ACTIVE`                           | `prod`                                                                                        |
| `INDOORPATH_DB_URL`                                | 例如 `jdbc:mysql://db.example.org:3306/indoorpath?sslMode=VERIFY_IDENTITY`，不在 URL 中放密码 |
| `INDOORPATH_DB_USERNAME`、`INDOORPATH_DB_PASSWORD` | 由部署端提供，数据库账号需要执行迁移的权限                                                    |
| `INDOORPATH_JWT_ISSUER`                            | 身份服务签发令牌时使用的 `iss`                                                                |
| `INDOORPATH_JWT_PUBLIC_KEY`                        | X.509 格式 RSA 公钥，例如 `file:/run/keys/indoorpath-public.pem`                              |
| `INDOORPATH_SECURITY_AUDIENCE`                     | 默认 `indoorpath-api`                                                                         |
| `INDOORPATH_ALLOWED_ORIGINS`                       | 可选，同源部署留空。跨域时填写逗号分隔的完整来源，例如 `https://map.example.org`              |

Spring 校验 Bearer 令牌的签名、签发方、受众、主体和过期时间。签发令牌、微信登录和 H5 会话交换由后续身份服务负责。开发环境不附带管理员账号。需要在本地联调鉴权时，可用 `INDOORPATH_SECURITY_PUBLICKEY` 和 `INDOORPATH_SECURITY_ISSUER` 显式设置测试公钥及签发方。

## 接口约定

已实现健康检查与已发布楼宇的公开查询。楼宇管理按角色授权。采集路径仅配置权限。未列出的路径默认拒绝访问。

| 路径，相对于 `/api/indoorpath/v1` | 方式     | 访问条件             |
| --------------------------------- | -------- | -------------------- |
| `/health`                         | GET      | 公开                 |
| `/public/**`                      | GET      | 仅供已发布的楼宇数据 |
| `/admin/publications/**`          | 管理操作 | 见下方角色表 |
| `/surveys/**`                     | GET      | `survey:read`        |
| `/surveys/**`                     | POST     | `survey:write`       |

普通 JSON 接口用 `ApiResponse.ok(data)` 返回数据，发生预期错误时抛出 `ApiException(ApiError.…)`。HTTP 状态码保留原意。响应头 `X-Request-Id` 与正文 `requestId` 相同，查询日志时用这个编号。

```json
{
  "requestId": "86b94fcc-a3d8-4ae9-ad30-65ce63aab55b",
  "data": { "status": "UP" }
}
```

参数错误的响应示例

```json
{
  "requestId": "2a933211-dd52-457b-8511-63b320b8e1e7",
  "error": "invalid_request",
  "message": "请检查请求参数。",
  "violations": [{ "field": "size", "message": "数值超出范围。" }]
}
```

- 控制器使用 `@Valid` 校验输入。分页接收 `@Valid @ModelAttribute PageQuery`，从第 1 页开始，默认 20 条，最多 100 条。查询要给出稳定的排序，再用 `PageResult.of` 封装结果。
- 服务层声明事务，仓储层用 `JdbcClient` 绑定 SQL 参数。发布或回退时在同一事务内调用 `ChangeAudit.record`。操作人取自已验证的后台会话或令牌主体，核实依据只传记录编号。事务失败时审计写入一起回滚。
- 日志只记录请求编号、状态、错误码、耗时和必要的异常类型。不要在异常消息、访问日志或审计表里写原始问题、照片、Wi-Fi 样本、授权头或密钥。
- 管理员登录暂时锁定时返回 429 和 `rate_limited`。访客问路独立使用 Redis 限流。

### 获取和提交图形验证码

V13 创建 `login_captcha` 表。后台初始化和登录用 `GET /api/indoorpath/v1/admin/auth/captcha`，校内登录用 `GET /api/indoorpath/v1/campus/captcha`。两端的验证码不能互用。

1. 用响应中的 `data.image` 显示 PNG 图片，保存 `data.captchaId`。图片有效期为 `data.expiresInSeconds` 秒，当前为 120 秒。响应禁止缓存。
2. 提交登录表单时带上 `captchaId` 和 `captcha`。将 `captcha` 作为 4 位数字字符串传递，保留开头的零。
3. 服务端先验证图片中的数字，再核对账号和密码。验证码只能验证一次，输入有误或密码错误都要重新取图。验证码错误返回 HTTP 400 和 `captcha_invalid`，已过期或已用过则返回 HTTP 400 和 `captcha_expired`。输错验证码不计入密码错误次数。

## 已发布的楼宇数据接口

以下 GET 路径以 `/api/indoorpath/v1/public/buildings` 为前缀。响应数据位于 `data` 字段中。测试楼宇 ID 为 `shuangli`。

| 路径 | 内容 |
| --- | --- |
| 前缀本身 | 已发布的楼宇及其当前版本 |
| `/{id}/manifest` | 版本标识、楼层开放状态、地点数及已校验的 OSS 插图 |
| `/{id}/snapshot?snapshotId=shuangli-v1` | 整份楼图、房间、设施、起点、节点、边、换层连接和变更记录 |
| `/{id}/rooms?floor=2&zone=east&q=报告厅` | 房间目录，楼层、区域和关键词均可省略 |
| `/{id}/floors/1/rooms/西6102` | 指定楼层内的单个地点，按房间 ID 精确匹配 |

快照接口只读取当前发布版本。请求的版本与当前版本不符时返回 409，此时应重新读取清单。楼宇或精确地点不存在时返回 404。没有上传记录的资源不返回外链。初始 H2 测试库没有云端上传记录。

H5 联调时启动本机 MySQL 配置，再在前端目录运行 `node tests/catalog-integration.mjs`。客户端通过整份快照进行本地查找，无需上传访客的查询、当前位置或行程。

1. 以 `buildingId + floor + roomId` 标识地点，房间 ID 保留字符串原值。前端的 `shuangli-1f`、`shuangli-2f` 是楼层模型 ID。两层共用楼宇 ID `shuangli`。一楼东6102 的 ID 为 `6102`，西6102 为 `西6102`。两层的东男厕都叫 `wc-east-men`。
2. 对照前端 `../IndoorPath/src/data/building.js` 校验一楼 33 处、二楼 28 处。三至八楼保留为示意模型。未发布的楼层、房间或起点查询失败时不得自动改到一楼或默认房间。
3. 对照 `floorConnections.js` 和 `navigationRestrictions.js` 处理换层。路网与通行限制按版本一起发布和回退。当前未登记 Wi-Fi 接入点，接入点映射不在本次发布范围内。
4. 变更记录兼容 `src/data/placeChanges.js` 的 `updated`、`moved`、`deleted`。缺失记录与明确撤销分开处理，避免把更名或数据暂缺误判为删除。
5. 位置、导航进度、收藏、历史和偏好继续保存在设备上。查目录和计算路线不依赖网络，客户端没有自动上传这些数据的入口。

## 管理员登录和权限

V5 创建 `admin_account`、`admin_session` 和 `admin_setup`。首次在后端目录运行 `python3 scripts/prepare-admin.py`，然后启动 `local,mysql`。在前端目录用 `npm run dev:admin` 打开 [本机管理后台](http://127.0.0.1:26124/)。将 `config/admin-setup.properties` 中等号后的初始化码粘贴到页面，设置账号密码。文件仅当前用户可读，已在忽略列表中。不要提交或转发。生产环境从 `INDOORPATH_ADMIN_SETUP` 注入独立随机码，建议使用 32 个随机字节的 Base64URL 编码。初始化完成后可移除该配置，再次启动不会重置账号。

地图权限覆盖当前系统的全部楼宇。网页登录和外部 JWT 分开校验。校内人员管理只接受管理员或人事专员的网页会话。

| 角色 | 允许的操作 | 地图权限 |
| --- | --- | --- |
| 人事专员 HR | 查询校内人员、批量导入学号和工号、重置校内登录密码、修改自己的后台密码 | 无 |
| 只读人员 VIEWER | 查看楼栋、地图、房间、草稿、地点资料、通行状态、封闭记录和历史版本，修改自己的密码 | map:read |
| 采集员 EDITOR | 查看楼栋、地图、草稿和历史版本，修改自己的密码。新建和编辑草稿、导入模型、维护楼层、房间与通道。管理地点资料，查看通行状态和封闭记录，设置或解除紧急封闭 | map:edit |
| 管理员 ADMIN | 查看楼栋、地图、草稿和历史版本，修改自己的密码。新建和编辑草稿、导入模型、维护楼层、房间与通道。管理地点资料，查看通行状态和封闭记录，设置或解除紧急封闭。发布地图、回退版本、放弃或重置草稿。新增、改名、启停楼栋，添加账号、调整角色、启停账号 | map:admin，楼栋写入与账号管理仅接受管理员网页会话 |

V8 将原发布员账号转为采集员，注销这些账号的旧会话。签发给外部服务的地图管理权限使用 `map:admin`，旧的 `map:publish` 不再授予权限。

路径相对于 `/api/indoorpath/v1/admin`。网页与 API 同源。写操作使用 JSON。登录和初始化携带 `X-Admin-Request: 1`，其他会话写入携带 `X-Admin-CSRF`，其值来自登录响应或 `GET /auth/me` 的 `data.csrf`。

| 请求 | 用途 |
| --- | --- |
| GET /auth/status | 检查是否需创建首位管理员 |
| GET /auth/captcha | 获取后台初始化或登录所需的图形验证码 |
| POST /auth/setup | 提交 code、username、password、captchaId 和 captcha，仅首次生效 |
| POST /auth/login | 提交 username、password、captchaId 和 captcha，返回身份及 HttpOnly 会话 Cookie |
| GET /auth/me | 当前账号、角色、会话到期时间和 CSRF 值 |
| POST /auth/refresh | 携带 X-Admin-CSRF 续期，更新 HttpOnly 会话 Cookie，无须验证码 |
| POST /auth/logout | 注销当前会话 |
| POST /auth/password | 提交 current 和 next，成功后所有设备需重新登录 |
| GET /accounts | 列出账号、角色与启用状态 |
| POST /accounts | 提交 username、password 和 role |
| PATCH /accounts/{name} | 同时提交 role 和 enabled，撤销该账号的所有旧会话 |
| GET /personnel | 按编号片段 `q`、人员类型 `kind` 和页码 `page` 查询名册，每页 20 人 |
| POST /personnel/import | 提交 `{"entries":[{"number":"00123456","kind":"STUDENT"},{"number":"T100002","kind":"STAFF"}]}`，每批 1 至 5000 条。返回新增数、跳过数和名册已有的编号 |
| POST /personnel/reset | 提交 `{"number":"00123456"}`。旧密码及未使用的改密凭据失效，清除临时锁定，下次登录必须改密 |

账号以小写英文字母开头，共 3 至 40 位，可含数字、短横线和下划线。密码至少 12 个字符，UTF-8 不超过 72 字节。数据库保存 BCrypt 密码摘要和会话令牌摘要。连续 5 次密码错误会暂停该账号登录 5 分钟。管理员不能自行停用或修改自己的角色。后台操作人以 `admin:账号` 记入变更审计。

每次登录或续期后，会话有效期为 8 小时。距上次登录或续期满 10 分钟后，用户再次操作时，管理端自动请求续期。仅查看会话信息不会延长有效期。

## 校内登录与改密

V10 创建 `campus_account`，V11 允许人事专员角色，V12 新增 `campus_person` 名册和 `reset_required` 标记。管理员在「账号管理」分配人事专员角色。管理员和人事专员都能在「校内人员管理」中导入和重置。两项操作均写入变更审计。重复导入不会修改已有账号的类型或密码。

以下路径以 `/api/indoorpath/v1/campus` 为前缀。

1. 用 `GET /captcha` 获取图形验证码。向 `POST /login` 提交 `number`、`password`、`captchaId` 和 `captcha`。
2. 首次或重置后使用编号后 6 位登录，响应包含 `mustChangePassword`、`afterReset` 和 5 分钟内有效的一次性 `challenge`。向 `POST /first-password` 提交 `number`、`challenge` 和新密码 `password` 后才能解锁本机记录。这一步无须再次填写验证码。

重置后沿用原存储密钥。已解锁的设备会保持登录，直到退出、冷启动或连续 8 小时未操作。

## 楼宇数据管理

管理接口的路径前缀为 `/api/indoorpath/v1/admin/publications/{building}`。双理楼的 `building` 为 `shuangli`。后台使用会话认证，服务间调用可继续使用带相应权限的 Bearer 令牌。未登录返回 401，只有采集权限返回 403。可以在前端目录运行 `node tests/map-publications.mjs`，它会用打包好的后端、临时签名密钥和独立 H2 库完成全流程测试。

V4 迁移增加 `map_draft`、`map_release` 和 `closed_passage`。每栋楼共用一份草稿，发布前访客只能看到原图。管理端先取 `GET /versions` 中当前版本的 `snapshotId`，新建草稿时将它作为 `baseId`。也可从公开清单读取当前版本号。

| 方法和路径 | 操作 |
| --- | --- |
| GET /versions?page=1&size=20 | 已发布版本，按版本号倒序排列。包含操作人、依据、上版和回退来源 |
| GET /versions/{snapshot} | 管理端历史详情，含暂停开放的楼层模型 |
| POST /drafts | 新建草稿，请求体 `{"baseId":"shuangli-v1"}` |
| GET /draft | 读取草稿编号、编辑次数、地图、区域和全部走廊段。未建草稿返回 404 |
| DELETE /drafts/{id}?edit=0 | 放弃草稿。已使用的版本号保留，历史版本不变 |
| POST /drafts/{id}/publish?edit=3 | 发布指定草稿，请求体 `{"evidenceRef":"FIELD-001"}` |
| POST /rollback | 请求体 `{"baseId":"当前快照编号","targetId":"shuangli-v1","evidenceRef":"FIELD-002"}` |

以下路径接在 `/drafts/{id}` 后，`id` 是草稿的 `snapshotId`。每次写入都在 URL 中附加 `?edit=当前编辑次数`。首次为 0，保存整层房间后使用 `data.draft.edit`，其他编辑操作使用 `data.edit`。发生版本冲突时刷新草稿和版本列表，核对别人的改动后再提交。错误请求不会消耗编辑次数。

| 方法和路径 | 操作或示例请求体 |
| --- | --- |
| POST /floors | 在楼顶追加空楼层，`{"floor":9,"label":"9F"}` |
| PATCH /floors/2 | 可单改标签、导航开关、默认起点或默认房间，`{"label":"2F","navigable":true,"defaultStartId":"central-stair-start","defaultRoomId":"西6202"}` |
| DELETE /floors/9 | 删除顶层空白占位。已建模楼层可用 `{"navigable":false}` 暂停导航，保留原图和房间 |
| POST /floors/3/model | 给空白楼层录入模型，字段见 Swagger 的 FloorModel，完整示例见前端 tests/map-publications.mjs |
| POST /floors/2/rooms | 新增房间，字段见下文 |
| PATCH /floors/2/rooms | 保存本层画布，`{"add":[],"update":[{"id":"6207","patch":{"name":"大报告厅"}}],"remove":[]}` |
| PATCH /floors/2/rooms/6207 | 按楼层和房间 ID 修改，`{"name":"大报告厅"}`。未提交的字段保持原值 |
| DELETE /floors/2/rooms/6209 | 从草稿删除。若删除默认房间，发布前要另选默认房间 |
| PUT /floors/1/passages/0 | 封闭单层走廊的一段，`{"closed":true,"reason":"地面维修"}`。编号来自草稿 passages 的 edge，同层双向生效 |
| PUT /connectors/central-lifts | 暂停跨层电梯，`{"closed":true,"reason":"电梯检修"}`。走廊和换层通道都可用 `{"closed":false}` 重新开放 |
| POST /connectors | 登记换层点，`{"id":"lift23","name":"中央电梯","kind":"lift","weight":24,"from":{"floor":2,"nodeId":"lift-start"},"to":{"floor":3,"nodeId":"lift"}}` |

V9 将房间用途 `purpose` 与房间名称 `name` 分开保存。旧地图原先将名称作为用途，迁移时沿用这一显示值，待核实的记录保留为空。确认用途时传 `{"purposeUncertain":false,"purpose":"举办学术讲座"}`，用途需填写 1 至 160 个字符。仅传 `purpose` 也会确认用途。改回待确认时只传 `{"purposeUncertain":true}`，清除旧用途。两项都省略时，新增房间默认待确认，修改已有房间保留原用途。地图发布后，访客可按用途搜索。

画布按楼层提交。三个数组都要传，`add` 放新增房间，`update` 放房间 ID 和要改的字段，`remove` 放要删除的房间 ID。每次提交 1 至 500 间房，每个 ID 只出现一次。服务端在同一事务中校验、写入并逐间记录审计。任一项失败则整批回滚。成功后编辑次数加 1，`data.rooms` 返回保存后的本层所有房间。

修改位置时传完整的 `location`。省略 `outline` 表示矩形。带转角的房间要传 `outline`，按图上顺时针顺序列出 4 至 48 个 `{x,z}` 墙角，末尾不重复起点。相邻墙边互相垂直，轮廓不能自交。中心、宽度和进深按外接矩形填写，门点须落在对应墙边。服务端根据轮廓生成三维显示所需的 `parts`。只改名称时省略 `location`，保留原有轮廓。

下方新增房间示例仅供测试。坐标使用楼层平面图的单位。先从草稿的 `zones` 和楼层 `nodes` 核对分区与走廊节点。房间 ID 创建后保持不变，改房间号用 `code`。来源、封闭原因和地点更新会向访客展示，请勿填写内部信息。发布依据只填核实记录编号。

```json
{
  "id": "test",
  "code": "东6299",
  "name": "测试室",
  "purposeUncertain": false,
  "purpose": "实验教学",
  "numbered": true,
  "source": "测试平面图",
  "tags": ["办公"],
  "location": {
    "zone": "east", "anchor": "hall-report", "x": 0, "z": 26,
    "width": 2, "depth": 4, "doorX": 0, "doorZ": 24, "doorSide": "north"
  }
}
```

楼层自一楼连续编号。一楼保持开放。仅有示意图的楼层不能直接开放导航。先录入模型和连通的走廊，再添加房间，指定可用的默认起点与房间，最后登记实测换层点并开放。东端楼梯全楼禁用，中部直楼梯的一楼入口不能通行。封闭通道可以导致路线暂时不可达。公开快照从可用路网移除已封闭的走廊，另在 `closedPassages` 给出说明。

发布和回退在同一事务中校验数据、比较地点变化、写入审计和切换公开版本。回退会复制本楼已发布的历史地图，生成更高的版本号。若已有草稿，须先发布或明确放弃。临时停用楼层保留房间。房间改名、位置变更、删除分别记录为 updated、moved、deleted。回退恢复的房间按同一 ID 更新。设备重新启动后加载已下载的新图，行程中途不会切换路网。


## 首版访客问路与临时通行

V6 新增 guide_knowledge 和 passage_event。地图发布、放弃草稿、回退不会清空临时限制。走廊按楼层和无序节点对标识，连接按连接编号标识，维护模型时请保留原有地点和通道编号。

- `POST /api/indoorpath/assistant` 免登录。使用服务端环境变量 DEEPSEEK_API_KEY。Redis 通过 SPRING_DATA_REDIS_HOST、SPRING_DATA_REDIS_PORT、SPRING_DATA_REDIS_PASSWORD 配置。默认每个来源地址每分钟 30 次，限流服务不可用时返回 503。若使用代理，请确保服务端只信任部署环境中明确配置的代理地址。
- 请求包含 buildingId、snapshotId、passageRevision、questions、effort、stream，可附带 context 和 image。最近四个问题，每个最多 180 字。image 为单张图片的 data URL，解码后最多 2 MiB。模型调用最长 75 秒。
- stream=true 返回每行一个 JSON 的 thinking、delta 和 done，出错返回 error。thinking 是进度信号，不回传模型内部推理。正文核对后按句分发，路线步骤由设备路网生成。
- `GET /api/indoorpath/v1/public/buildings/{id}/passages` 提供当前地图号、通行版本、限制原因、通道标识与有效房间别名。
- 管理接口沿用 /api/indoorpath/v1/admin/publications/{id}。GET /operations 查询知识、地点、通行和最近 50 条操作。POST /knowledge、PUT /knowledge/{key}、DELETE /knowledge/{key}?edit=... 维护知识，编辑需传当前 edit。PUT /passages 提交 snapshotId、passageRevision、target、closed、reason。修改限采集员和管理员，冲突后刷新再提交。
