alter table notification_settings
  drop constraint if exists notification_settings_mode_check;

alter table notification_settings
  add constraint notification_settings_mode_check
  check (mode in ('off', 'enabled', 'all', 'selected'));
