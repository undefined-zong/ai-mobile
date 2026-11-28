-- 记账：手机上传每个开了"自动记账"的角色记账要的东西（角色卡、Ta的经济和最近的经济情况、共同存钱罐、今天的节律、今天和你、最近几天的账）；
-- Cron 每晚 21:00（按上传的时区）替Ta记当天的账，一个角色一天一份，结果留给手机拉取
CREATE TABLE ledger_contexts (
  character_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE ledger_entries (
  character_id TEXT NOT NULL,
  date TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  data TEXT,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  done_at INTEGER,
  PRIMARY KEY (character_id, date)
);
CREATE INDEX ledger_entries_done ON ledger_entries(done_at);
