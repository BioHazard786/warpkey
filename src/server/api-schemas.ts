/** JSON carries dates as ISO strings; these variants of the shared schemas accept them. */
import { z } from "zod";

import {
  credentialInputSchema,
  credentialPatchSchema,
} from "@/lib/credential-types";

const rotateBy = z.coerce.date().nullable().optional();

export const apiCredentialInput = credentialInputSchema.extend({ rotateBy });

export const apiCredentialPatch = credentialPatchSchema.extend({ rotateBy });
