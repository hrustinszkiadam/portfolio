CREATE TABLE `education` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`entry` text NOT NULL,
	`entry_hu` text
);
--> statement-breakpoint
CREATE TABLE `languages` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`name_hu` text,
	`level` text NOT NULL,
	`level_hu` text
);
--> statement-breakpoint
CREATE TABLE `profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`headline` text NOT NULL,
	`headline_hu` text,
	`description` text NOT NULL,
	`description_hu` text,
	`employer` text NOT NULL,
	`email` text NOT NULL,
	`linkedin_url` text NOT NULL,
	`github_url` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sections` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`label_hu` text,
	`title` text NOT NULL,
	`title_hu` text,
	`place` text NOT NULL,
	`place_hu` text,
	`intro` text,
	`intro_hu` text
);
--> statement-breakpoint
CREATE TABLE `timeline` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`ongoing` integer DEFAULT false NOT NULL,
	`title` text NOT NULL,
	`title_hu` text,
	`note` text NOT NULL,
	`note_hu` text
);
--> statement-breakpoint
CREATE TABLE `tool_groups` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`name` text NOT NULL,
	`name_hu` text
);
--> statement-breakpoint
CREATE TABLE `tools` (
	`id` integer PRIMARY KEY NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`group_id` integer NOT NULL,
	`name` text NOT NULL,
	`name_hu` text,
	`at_work` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `tool_groups`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `projects` ADD `title_hu` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `summary_hu` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `detail_hu` text;