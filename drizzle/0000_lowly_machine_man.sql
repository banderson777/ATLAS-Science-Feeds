CREATE TABLE `ingestion_control` (
	`id` text PRIMARY KEY NOT NULL,
	`lease_until` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ingestion_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`state` text NOT NULL,
	`summary` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `source_health` (
	`id` text PRIMARY KEY NOT NULL,
	`file` text NOT NULL,
	`category` text NOT NULL,
	`refresh_mode` text NOT NULL,
	`scope` text NOT NULL,
	`last_attempt` text,
	`last_success` text,
	`data_start` text,
	`data_end` text,
	`record_count` integer DEFAULT 0 NOT NULL,
	`document_count` integer DEFAULT 0 NOT NULL,
	`located_count` integer DEFAULT 0 NOT NULL,
	`sky_count` integer DEFAULT 0 NOT NULL,
	`stale_after_hours` integer,
	`state` text NOT NULL,
	`last_error` text,
	`geography` text,
	`updated_at` text NOT NULL
);
