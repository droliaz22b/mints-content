/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE ONLY: creates the separate `youtube_videos` collection for the YouTube Calendar.
// It never touches the `recipes` collection (schema, rules or records). The optional
// `recipe` relation is a read-only reference with cascadeDelete OFF.
// Down migration removes ONLY `youtube_videos`.

migrate((app) => {
  // Idempotent: production may already have it (created via scripts/create-youtube-collection.mjs).
  try { app.findCollectionByNameOrId("youtube_videos"); return } catch (_) {}

  const recipes = app.findCollectionByNameOrId("recipes")

  const users = '@request.auth.id != "" && @request.auth.collectionName = "users"'
  const editors = users + ' && @request.auth.role != "viewer"'

  const longText = (name) => ({ name, type: "text", max: 200000 })
  const shortText = (name, max = 500) => ({ name, type: "text", max })
  const num = (name) => ({ name, type: "number" })

  const collection = new Collection({
    type: "base",
    name: "youtube_videos",
    listRule: users,
    viewRule: users,
    createRule: editors,
    updateRule: editors,
    deleteRule: '@request.auth.collectionName = "users" && @request.auth.role = "admin"',
    fields: [
      { name: "recipe", type: "relation", collectionId: recipes.id, maxSelect: 1, cascadeDelete: false, required: false },
      { name: "video_name", type: "text", required: true, max: 300 },
      { name: "type", type: "select", required: true, maxSelect: 1, values: ["New", "Re-upload"] },
      { name: "upload_date", type: "date" },
      {
        name: "yt_status", type: "select", maxSelect: 1,
        values: ["Script", "Shooting", "Editing", "Dubbing", "Ready to Upload", "Scheduled", "Published"],
      },
      { name: "current_url", type: "url" },
      { name: "new_url", type: "url" },
      shortText("youtube_title"),
      shortText("backup_title_1"),
      shortText("backup_title_2"),
      shortText("thumbnail_text", 200),
      longText("description"),
      shortText("tags", 2000),
      longText("pinned_comment"),
      longText("fb_caption"),
      longText("script"),
      { name: "dubbing_checklist", type: "json", maxSize: 200000 },
      { name: "translations", type: "json", maxSize: 200000 },
      { name: "notify_subscribers", type: "bool" },
      num("old_views"),
      num("old_avg_pct_viewed"),
      num("old_ctr"),
      num("old_year"),
      longText("notes"),
      num("day7_retention_30s"),
      num("day7_ctr"),
      num("day14_views"),
      num("subs_per_1000"),
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_youtube_videos_upload_date ON youtube_videos (upload_date)",
      "CREATE INDEX idx_youtube_videos_recipe ON youtube_videos (recipe)",
    ],
  })

  app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("youtube_videos")
  app.delete(collection)
})
