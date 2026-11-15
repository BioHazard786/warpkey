CREATE TABLE `audit_log` (
	`action` text NOT NULL,
	`actor_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ip` text,
	`meta` text,
	`project_id` text,
	`target_id` text,
	`target_type` text NOT NULL,
	`user_agent` text,
	FOREIGN KEY (`actor_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `audit_log_project_idx` ON `audit_log` (`project_id`);--> statement-breakpoint
CREATE INDEX `audit_log_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `credential` (
	`attachments` text DEFAULT '[]' NOT NULL,
	`ciphertext` text NOT NULL,
	`created_by` text NOT NULL,
	`dek_iv` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`iv` text NOT NULL,
	`kek_version` integer NOT NULL,
	`needs_rotation` integer DEFAULT false NOT NULL,
	`project_id` text NOT NULL,
	`rotate_by` integer,
	`tags` text DEFAULT '[]' NOT NULL,
	`title` text NOT NULL,
	`type` text NOT NULL,
	`updated_by` text NOT NULL,
	`url` text,
	`username` text,
	`wrapped_dek` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `credential_project_idx` ON `credential` (`project_id`);--> statement-breakpoint
CREATE TABLE `credential_grant` (
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`credential_id` text NOT NULL,
	`granted_by` text NOT NULL,
	`permission` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`credential_id`, `user_id`),
	FOREIGN KEY (`credential_id`) REFERENCES `credential`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`granted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `credential_grant_user_idx` ON `credential_grant` (`user_id`);--> statement-breakpoint
CREATE TABLE `credential_version` (
	`ciphertext` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`credential_id` text NOT NULL,
	`dek_iv` text NOT NULL,
	`edited_by` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`iv` text NOT NULL,
	`kek_version` integer NOT NULL,
	`wrapped_dek` text NOT NULL,
	FOREIGN KEY (`credential_id`) REFERENCES `credential`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`edited_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `credential_version_credential_idx` ON `credential_version` (`credential_id`);--> statement-breakpoint
CREATE TABLE `project` (
	`archived_at` integer,
	`client_name` text,
	`created_by` text NOT NULL,
	`description` text,
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `project_member` (
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`granted_by` text NOT NULL,
	`project_id` text NOT NULL,
	`role` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`project_id`, `user_id`),
	FOREIGN KEY (`granted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_member_user_idx` ON `project_member` (`user_id`);