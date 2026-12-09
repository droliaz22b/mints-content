/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE ONLY: adds `sort_order` (manual card/row order) to youtube_videos.
// Never touches recipes. Idempotent. Down removes only this field.
migrate((app) => {
  const c = app.findCollectionByNameOrId("youtube_videos")
  if (c.fields.getByName("sort_order")) return
  c.fields.add(new NumberField({ name: "sort_order" }))
  app.save(c)
}, (app) => {
  const c = app.findCollectionByNameOrId("youtube_videos")
  if (!c.fields.getByName("sort_order")) return
  c.fields.removeByName("sort_order")
  app.save(c)
})
