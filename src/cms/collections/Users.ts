import type { CollectionConfig } from "payload";

import { cmsCollectionHooks } from "../hooks";

export const Users: CollectionConfig = {
  slug: "users",
  admin: {
    useAsTitle: "email",
  },
  auth: true,
  hooks: cmsCollectionHooks("users"),
  fields: [
    {
      name: "name",
      type: "text",
    },
  ],
};
