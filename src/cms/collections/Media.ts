import type { CollectionConfig } from "payload";

import { cmsCollectionHooks } from "../hooks";
import { authenticated } from "./access";

export const Media: CollectionConfig = {
  slug: "media",
  access: {
    create: authenticated,
    delete: authenticated,
    read: () => true,
    update: authenticated,
  },
  admin: {
    useAsTitle: "alt",
  },
  fields: [
    {
      name: "alt",
      type: "text",
    },
  ],
  upload: {
    staticDir: "media",
  },
  hooks: cmsCollectionHooks("media"),
};
