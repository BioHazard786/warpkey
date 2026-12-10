CREATE TABLE `secret_request` (
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`note` text,
	`project_id` text NOT NULL,
	`title` text,
	`token_hash` text NOT NULL,
	`type` text,
	`used_at` integer,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `secret_request_token_hash_unique` ON `secret_request` (`token_hash`);--> statement-breakpoint
CREATE INDEX `secret_request_project_idx` ON `secret_request` (`project_id`);