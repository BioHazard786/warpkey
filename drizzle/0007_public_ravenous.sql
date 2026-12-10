PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_share_link` (
	`ciphertext` text NOT NULL,
	`created_by` text NOT NULL,
	`credential_id` text,
	`expires_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`iv` text NOT NULL,
	`kind` text DEFAULT 'credential' NOT NULL,
	`max_views` integer NOT NULL,
	`pin_failures` integer DEFAULT 0 NOT NULL,
	`pin_proof_hash` text,
	`pin_salt` text,
	`project_id` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_share_link`("ciphertext", "created_by", "credential_id", "expires_at", "id", "iv", "kind", "max_views", "pin_failures", "pin_proof_hash", "pin_salt", "project_id", "views", "created_at") SELECT "ciphertext", "created_by", "credential_id", "expires_at", "id", "iv", "kind", "max_views", "pin_failures", "pin_proof_hash", "pin_salt", "project_id", "views", "created_at" FROM `share_link`;--> statement-breakpoint
DROP TABLE `share_link`;--> statement-breakpoint
ALTER TABLE `__new_share_link` RENAME TO `share_link`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `share_link_expires_idx` ON `share_link` (`expires_at`);