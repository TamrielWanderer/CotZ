-- Tables owned by the account portal (tools/account_portal).
-- The game server never reads or writes them. Safe to run more than once.
-- All dates are stored in UTC.

CREATE TABLE IF NOT EXISTS `portal_news` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(120) NOT NULL,
  `summary` varchar(255) NOT NULL DEFAULT '',
  `body` text NOT NULL,
  `image` varchar(32) NOT NULL DEFAULT '',
  `published_at` datetime NOT NULL,
  `created_by` int(10) unsigned NOT NULL DEFAULT '0',
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_portal_news_published_at` (`published_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `portal_events` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(120) NOT NULL,
  `tag` varchar(24) NOT NULL DEFAULT '',
  `summary` varchar(255) NOT NULL DEFAULT '',
  `body` text NOT NULL,
  `image` varchar(32) NOT NULL DEFAULT '',
  `starts_at` datetime NOT NULL,
  `ends_at` datetime NOT NULL,
  `featured` tinyint(1) unsigned NOT NULL DEFAULT '0',
  `created_by` int(10) unsigned NOT NULL DEFAULT '0',
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_portal_events_ends_at` (`ends_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
