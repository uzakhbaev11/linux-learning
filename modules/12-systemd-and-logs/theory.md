# Модуль 12. systemd и логи

> ⏱ ~2–3 занятия по часу. **Этот модуль выполняется в настоящей виртуальной машине Ubuntu**, а не в браузере.
> Как её создать — в первом же разделе.

## Зачем это всё

Представь большое здание: лифты, вентиляция, свет, охрана. Кто-то должен утром всё это включить,
следить, чтобы ничего не сломалось, а если лифт застрял — перезапустить его и записать в журнал, что случилось.
Это **завхоз** (или диспетчер).

В Linux такой завхоз называется **systemd**. Это самая первая программа, которая запускается при включении
компьютера, и она:
- **включает** все остальные службы (SSH, базу данных, веб-сервер, твой бэкенд);
- **следит** за ними и **перезапускает**, если что-то упало;
- **записывает в журнал** всё, что они говорят.

Зачем это бэкендеру. Допустим, ты запустил своё приложение на сервере командой `python3 server.py`. Работает! Но:
- закрыл терминал — приложение умерло;
- сервер перезагрузился ночью — приложение не поднялось;
- приложение упало из-за ошибки — никто его не перезапустил;
- где посмотреть, что оно писало перед падением?

systemd решает все четыре проблемы. На Ubuntu, Debian, CentOS и почти на любом VPS службами управляет именно он.

---

## Подготовка: виртуальная машина Ubuntu

В Linux на сайте systemd нет (там другой, упрощённый «завхоз»). Поэтому для этого модуля нужен
**настоящий Ubuntu**. Его можно запустить прямо на Mac в **виртуальной машине** (ВМ) —
это «компьютер внутри компьютера»: отдельный Linux, который работает в окошке и ничего не ломает на Mac.

Проще всего это сделать через **Multipass** — бесплатную программу от создателей Ubuntu.

**Шаг А. Установи Multipass** (в терминале **Mac**, один раз):
```bash
brew install --cask multipass
```
`brew` — установщик программ для Mac, `--cask` — значит «обычное приложение с окошками».

**Шаг Б. Создай ВМ** с Ubuntu 24.04 по имени `lab` (займёт 1–2 минуты, скачивается образ):
```bash
multipass launch 24.04 --name lab
```
- `launch` — «запустить новую ВМ»;
- `24.04` — версия Ubuntu;
- `--name lab` — имя машины, по нему будем к ней обращаться.

**Шаг В. Зайди в неё:**
```bash
multipass shell lab
```
Приглашение поменяется на `ubuntu@lab:~$` — ты внутри Ubuntu, пользователь `ubuntu`.
Пароль для `sudo` здесь не спрашивают.

**Шаг Г. Поставь в ВМ команду `lab`** (уже **внутри ВМ**):
```bash
curl -fsSL https://raw.githubusercontent.com/uzakhbaev11/linux-learning/main/lab/install-vm.sh | bash
```
Разберём: `curl` скачивает скрипт установки с GitHub, а `| bash` сразу его выполняет
(вспомни пайпы из модуля 4). Скрипт копирует курс в `/course` и создаёт команду `lab`. В конце увидишь:
```
✅ Готово. Команды курса: lab help
   Например: lab setup 12, затем lab check 12
```

Теперь всё как обычно: читаешь задания на сайте, выполняешь их в ВМ, проверяешь командой `lab check 12` в ВМ.

Полезные команды Multipass (в терминале **Mac**):
```bash
multipass list          # какие ВМ есть и запущены ли они
multipass stop lab      # выключить ВМ (файлы внутри сохранятся)
multipass start lab     # включить снова
```

> 💡 Эта же ВМ пригодится в итоговом проекте, не удаляй её.

---

## Шаг 1. Кто главный: PID 1

У каждой запущенной программы есть номер — **PID** (помнишь модуль 6). Посмотрим, кто под номером 1:
```bash
ps -p 1 -o pid,comm
```
```
    PID COMMAND
      1 systemd
```
- `ps` — список процессов, `-p 1` — только процесс номер 1, `-o pid,comm` — показать номер и имя.

Самый первый процесс — это systemd. Все остальные службы запускает он.

---

## Шаг 2. Что такое служба (service)

**Служба** (по-английски *service*, ещё говорят *сервис* или *демон*) — это программа, которая работает
в фоне постоянно: SSH-сервер, cron, база данных, веб-сервер, твой бэкенд.

У каждой службы есть имя с окончанием `.service`: `cron.service`, `ssh.service`, `myapp.service`.
Окончание обычно можно не писать: `cron` = `cron.service`.

Посмотрим, какие службы сейчас работают:
```bash
systemctl list-units --type=service --state=running
```
```
  UNIT                     LOAD   ACTIVE SUB     DESCRIPTION
  cron.service             loaded active running Regular background program processing daemon
  dbus.service             loaded active running D-Bus System Message Bus
  systemd-journald.service loaded active running Journal Service
  systemd-logind.service   loaded active running User Login Management
  ...
```
- `systemctl` — «**system** **c**on**t**ro**l**», пульт управления systemd. Почти все команды модуля начинаются с него.
- `list-units` — «покажи список», `--type=service` — только службы, `--state=running` — только работающие.

Колонки: `UNIT` — имя, `ACTIVE`/`SUB` — состояние (`active running` = работает), `DESCRIPTION` — описание.
Внизу будет блок `Legend: ...` — это просто пояснения к колонкам.

Если добавить `--no-legend`, шапки и пояснений не будет: останутся только строки со службами.
Это удобно, когда вывод нужно **посчитать** (пригодится в задании 1).

---

## Шаг 3. Состояние службы: `systemctl status`

Главная команда для «что там с сервисом?»:
```bash
systemctl status cron
```
```
● cron.service - Regular background program processing daemon
     Loaded: loaded (/usr/lib/systemd/system/cron.service; enabled; preset: enabled)
     Active: active (running) since Wed 2026-12-02 05:09:43 UTC; 10s ago
       Docs: man:cron(8)
   Main PID: 82 (cron)
      Tasks: 1 (limit: 9563)
     Memory: 332.0K (peak: 1.5M)
        CPU: 1ms
     CGroup: /system.slice/cron.service
             └─82 /usr/sbin/cron -f -P

Dec 02 05:09:43 lab systemd[1]: Started cron.service - Regular background program processing daemon.
Dec 02 05:09:43 lab cron[82]: (CRON) INFO (Running @reboot jobs)
```

Разберём по строкам — это нужно уметь читать:

| Строка | Что значит |
|--------|------------|
| `● cron.service - ...` | имя службы и описание. Зелёная `●` — работает, `×` — упала, `○` — остановлена |
| `Loaded: loaded (/usr/lib/.../cron.service; enabled; ...)` | systemd нашёл файл с описанием службы (путь в скобках); `enabled` — **автозапуск включён** |
| `Active: active (running) since ...; 10s ago` | **сейчас работает**, запущена 10 секунд назад |
| `Main PID: 82 (cron)` | номер главного процесса службы |
| `Memory`, `CPU` | сколько памяти и процессора съела |
| `CGroup: ... └─82 /usr/sbin/cron -f -P` | какая команда на самом деле запущена |
| строки с датой внизу | **последние записи из журнала** этой службы |

Если вывод длинный, `status` открывает его в листалке (как `less`): выход — `q`.
`--no-pager` выводит всё сразу без листалки.

Короткие вопросы «да/нет»:
```bash
systemctl is-active cron      # → active   (работает ли сейчас)
systemctl is-enabled cron     # → enabled  (включён ли автозапуск)
```

---

## Шаг 4. Unit-файл: «паспорт» службы

Откуда systemd знает, **как** запускать программу? Из **unit-файла** — текстового файла-инструкции.
Это как карточка для завхоза: «что это за прибор, как его включать, что делать, если сломался».

Пример для выдуманного приложения `shop-api` (у тебя в задании будет своё, `myapp`):

```ini
[Unit]
Description=Shop API
After=network.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/shop
EnvironmentFile=/home/ubuntu/shop/.env
ExecStart=/usr/bin/python3 /home/ubuntu/shop/api.py
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
```

Файл состоит из трёх **секций** — заголовков в квадратных скобках. Разберём каждую строку.

**`[Unit]` — общее описание**
- `Description=Shop API` — человеческое название. Его видно в `systemctl status`.
- `After=network.target` — «запускай меня **после** того, как поднимется сеть». Бэкенду без сети делать нечего.

**`[Service]` — как запускать**
- `User=ubuntu` — **от какого пользователя** запускать. Никогда не root! (Вспомни модуль 5: если приложение
  взломают, у взломщика будут только права этого пользователя.)
- `WorkingDirectory=...` — в какой папке запускать (как если бы ты сначала сделал туда `cd`).
- `EnvironmentFile=...` — откуда взять переменные окружения (модуль 7): файл `.env` вида `PORT=8000`.
- `ExecStart=...` — **команда запуска**. Пути пишут **полные**, от `/`: systemd не знает твоих
  `cd` и `PATH`. Поэтому `/usr/bin/python3`, а не просто `python3`.
- `Restart=on-failure` — что делать, если программа завершилась. Варианты:

  | Значение | Когда перезапускать |
  |----------|---------------------|
  | `no` | никогда (так по умолчанию) |
  | `on-failure` | только если упала с ошибкой |
  | `always` | всегда, даже если завершилась сама и без ошибки |

- `RestartSec=2` — подождать 2 секунды перед перезапуском (чтобы не перезапускать тысячу раз в секунду).

**`[Install]` — автозапуск при включении компьютера**
- `WantedBy=multi-user.target` — «включай меня при обычной загрузке системы».
  `multi-user.target` — это и есть «обычная загрузка сервера». Эта строка нужна, чтобы работал `enable` (шаг 6).

**Где лежат unit-файлы.** Свои кладут в `/etc/systemd/system/` (нужен `sudo`).
Системные лежат в `/usr/lib/systemd/system/` — их не трогаем.

---

## Шаг 5. Запуск, остановка, перезапуск

```bash
sudo systemctl start myapp       # запустить сейчас
sudo systemctl stop myapp        # остановить
sudo systemctl restart myapp     # остановить и снова запустить
```
Управлять службами может только администратор, поэтому `sudo`.

### Кейс: поменял unit-файл, а systemd «не заметил»

Ты отредактировал `/etc/systemd/system/myapp.service` и перезапускаешь службу:
```bash
sudo systemctl restart myapp
```
```
Warning: The unit file, source configuration file or drop-ins of myapp.service changed on disk. Run 'systemctl daemon-reload' to reload units.
```
systemd читает unit-файлы **один раз** и держит в памяти. Он говорит: «файл на диске изменился,
а я работаю по старой версии — попроси меня перечитать». Перечитать:
```bash
sudo systemctl daemon-reload
```
`daemon-reload` = «перезагрузи настройки демона (systemd)». Сама служба при этом **не перезапускается** —
для этого после него всё равно нужен `restart`.

**Правило:** изменил unit-файл → `daemon-reload` → `restart`.

### Кейс: поменял `.env`, а приложение всё ещё со старыми настройками

Программа читает переменные окружения **один раз, при запуске**. Пока она работает, изменения в `.env`
она не увидит. Значит, после правки `.env` службу нужно перезапустить (`restart`). `daemon-reload` тут не нужен —
unit-файл ведь не менялся.

---

## Шаг 6. Автозапуск: `enable` (и чем он отличается от `start`)

Это главная путаница новичков:
- **`start`** — запустить **прямо сейчас**. После перезагрузки сервера служба не поднимется.
- **`enable`** — включить **автозапуск при загрузке**. Прямо сейчас она от этого не запустится.

Как кнопка на лифте и расписание: `start` — нажать кнопку сейчас, `enable` — записать в расписание «включать каждое утро».

```bash
sudo systemctl enable myapp
```
```
Created symlink /etc/systemd/system/multi-user.target.wants/myapp.service → /etc/systemd/system/myapp.service.
```
systemd создал **ссылку** (symlink, модуль 2) в папке `multi-user.target.wants` — «список того, что хочет
запуститься при обычной загрузке». Вот зачем в unit-файле строка `WantedBy=multi-user.target`.

Обычно нужно и то и другое, поэтому есть сокращение:
```bash
sudo systemctl enable --now myapp     # включить автозапуск И запустить сейчас
sudo systemctl disable myapp          # выключить автозапуск
```

Как проверить: в `systemctl status` в строке `Loaded:` будет `enabled` вместо `disabled`.

---

## Шаг 7. Когда приложение падает

### Кейс: приложение упало, а systemd его поднял

Сделаем вид, что приложение упало (в учебном бэкенде для этого есть адрес `/crash`).
Через пару секунд смотрим статус:
```bash
systemctl status myapp
```
```
● myapp.service - My backend app (module 12)
     Loaded: loaded (/etc/systemd/system/myapp.service; enabled; preset: enabled)
     Active: active (running) since Wed 2026-12-02 05:10:07 UTC; 1s ago
   Main PID: 223 (python3)
```
Что изменилось: `since ... 1s ago` — служба запущена **только что**, и `Main PID` стал **другим**
(раньше был 192). Значит, старый процесс умер, а systemd запустил новый. Это и есть `Restart=`.

Сколько раз systemd перезапускал службу сам:
```bash
systemctl show -p NRestarts myapp
```
```
NRestarts=1
```
`show` выводит внутренние свойства службы, `-p NRestarts` — только одно свойство «число перезапусков».
⚠️ Счётчик считает **только автоматические** перезапуски и **обнуляется** после ручного `restart`.

### Кейс: служба не запускается

Вот как выглядит сломанная служба (в unit-файле указан несуществующий файл):
```
× broken.service
     Loaded: loaded (/etc/systemd/system/broken.service; static)
     Active: failed (Result: exit-code) since Wed 2026-12-02 05:10:09 UTC; 1s ago
    Process: 269 ExecStart=/usr/bin/python3 /home/ubuntu/nope.py (code=exited, status=2)

Dec 02 05:10:09 lab python3[269]: /usr/bin/python3: can't open file '/home/ubuntu/nope.py': [Errno 2] No such file or directory
Dec 02 05:10:09 lab systemd[1]: broken.service: Failed with result 'exit-code'.
```
- `×` и `Active: failed` — служба упала;
- `status=2` — программа завершилась с кодом ошибки 2 (модуль 8: не ноль = ошибка);
- **самое полезное — строки журнала внизу**: «can't open file ... No such file or directory» — путь неверный.

Все упавшие службы разом: `systemctl --failed`.

Правило отладки: **`systemctl status` → читай последние строки → если мало, `journalctl`** (следующий шаг).

---

## Шаг 8. Журнал: `journalctl`

Всё, что служба печатает на экран (stdout и stderr, модуль 4), systemd сохраняет в **журнал**.
Не нужно настраивать файлы логов: приложение просто пишет в консоль, а systemd всё запоминает с датой и временем.

`journalctl` = «**journal** **c**on**t**ro**l**» — программа для чтения журнала.

```bash
journalctl -u myapp
```
`-u` = **u**nit — «только записи этой службы». Без `-u` покажет журнал всей системы (очень много).

```
Dec 02 05:10:04 lab systemd[1]: Started myapp.service - My backend app (module 12).
Dec 02 05:10:04 lab python3[192]: myapp started on port 8000 as user ubuntu
Dec 02 05:10:05 lab python3[192]: request: "GET /health HTTP/1.1" 200 -
Dec 02 05:10:05 lab python3[192]: request: "GET /crash HTTP/1.1" 500 -
Dec 02 05:10:05 lab python3[192]: FATAL: crash requested via /crash, exiting with code 1
Dec 02 05:10:05 lab systemd[1]: myapp.service: Main process exited, code=exited, status=1/FAILURE
Dec 02 05:10:05 lab systemd[1]: myapp.service: Failed with result 'exit-code'.
Dec 02 05:10:07 lab systemd[1]: myapp.service: Scheduled restart job, restart counter is at 1.
Dec 02 05:10:07 lab systemd[1]: Started myapp.service - My backend app (module 12).
Dec 02 05:10:07 lab python3[223]: myapp started on port 8000 as user ubuntu
```

Разберём одну строку:
```
Dec 02 05:10:05   lab   python3[192]:   FATAL: crash requested via /crash, exiting with code 1
└──────┬──────┘   └┬┘   └─────┬─────┘   └──────────────────────┬─────────────────────────┘
  дата и время    имя      кто написал                       сам текст
                  сервера  (программа[PID])
```

А теперь весь кусок как историю:
1. `systemd[1]: Started ...` — systemd запустил службу;
2. `python3[192]: myapp started ...` — приложение (PID 192) сообщило, что стартовало;
3. `request: "GET /health" 200` — приходили запросы, всё хорошо;
4. `FATAL: ...` — приложение написало об ошибке и завершилось;
5. `Main process exited, ... status=1/FAILURE` — systemd заметил: процесс умер с ошибкой;
6. `Scheduled restart job, restart counter is at 1` — systemd решил перезапустить (это работа `Restart=`);
7. `python3[223]: myapp started` — новый процесс (уже PID 223) снова работает.

Записи от `systemd[1]` пишет сам «завхоз», остальные — твоё приложение.

### Полезные варианты

```bash
journalctl -u myapp -f                    # следить в реальном времени (как tail -f), выход Ctrl+C
journalctl -u myapp -n 20                 # только последние 20 строк
journalctl -u myapp --since "10 min ago"  # за последние 10 минут
journalctl -u myapp --since today         # за сегодня
journalctl -u myapp -p err                # только ошибки (priority = error)
journalctl -u myapp --no-pager            # без листалки: для сохранения в файл через > или для |
```
- `-f` = **f**ollow, «следовать» — та же буква, что у `tail -f` из модуля 3.
- `-n 20` = **n**umber, «сколько строк».
- Обычно `journalctl` открывает листалку (как `less`). Если направить вывод в файл, пиши `--no-pager`,
  иначе можно получить не то, что ждёшь.

Если журнал пустой, ты увидишь `-- No entries --` — значит, подходящих записей нет.

> Чтобы читать журнал без `sudo`, пользователь должен быть в группе `adm` или `systemd-journal`
> (модуль 5). В Multipass пользователь `ubuntu` уже в группе `adm`.

---

## Шпаргалка

| Команда | Что делает |
|---------|-----------|
| `systemctl status NAME` | состояние + последние строки журнала |
| `sudo systemctl start / stop / restart NAME` | запустить / остановить / перезапустить сейчас |
| `sudo systemctl enable / disable NAME` | включить / выключить автозапуск |
| `sudo systemctl enable --now NAME` | автозапуск + запустить сейчас |
| `sudo systemctl daemon-reload` | перечитать unit-файлы после правки |
| `systemctl is-active / is-enabled NAME` | короткий ответ: работает? автозапуск? |
| `systemctl list-units --type=service --state=running` | все работающие службы |
| `systemctl --failed` | все упавшие службы |
| `journalctl -u NAME` | журнал службы (`-f`, `-n`, `--since`, `-p err`, `--no-pager`) |

---

## 💼 В реальной работе

Типичный деплой бэкенда на VPS:
1. Код приезжает на сервер (`git pull` или через CI/CD).
2. Для приложения пишут unit-файл: отдельный пользователь в `User=`, `Restart=on-failure`, `.env` в `EnvironmentFile=`.
3. `sudo systemctl enable --now myapp` — приложение работает и переживает перезагрузку сервера.
4. Перед приложением ставят Nginx: он принимает запросы на порты 80/443 и передаёт их на порт приложения.
5. Что-то сломалось → `systemctl status myapp` → `journalctl -u myapp -n 100`.

Ночью приложение упало из-за ошибки? systemd поднимет его через пару секунд, а в журнале останется след:
что случилось и когда. Утром ты читаешь лог, а не узнаёшь о падении от пользователей.

Docker решает ту же задачу похожими идеями: `restart: always` в docker-compose — прямой родственник
`Restart=always`, а `docker logs` — родственник `journalctl -u`.

## 📝 Мини-словарик

| Слово | Простыми словами |
|-------|------------------|
| systemd | «завхоз» Linux: запускает службы, следит за ними, ведёт журнал |
| служба (service, демон) | программа, которая постоянно работает в фоне |
| unit-файл | текстовый «паспорт» службы: как её запускать |
| `start` / `stop` | включить / выключить сейчас |
| `enable` / `disable` | включить / выключить автозапуск при загрузке |
| `daemon-reload` | попросить systemd перечитать unit-файлы |
| журнал (journal) | все сообщения служб с датой и временем |
| ВМ (виртуальная машина) | отдельный компьютер, работающий внутри твоего |

---

👉 Задания: `lab tasks 12`
