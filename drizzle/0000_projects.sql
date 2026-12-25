CREATE TABLE `projects` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`visible` integer DEFAULT true NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`detail` text,
	`tech` text DEFAULT '' NOT NULL,
	`live_url` text,
	`source_url` text
);
