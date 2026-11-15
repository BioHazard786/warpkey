CREATE TABLE `share_link` (
	`ciphertext` text NOT NULL,
	`created_by` text NOT NULL,
	`credential_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`iv` text NOT NULL,
	`max_views` integer NOT NULL,
	`project_id` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `share_link_expires_idx` ON `share_link` (`expires_at`);