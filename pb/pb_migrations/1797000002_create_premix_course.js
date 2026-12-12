/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE ONLY: creates the separate `premix_course` collection for the Premix
// Course board. It never touches any other collection. Down migration removes
// ONLY `premix_course`.

migrate((app) => {
  // Idempotent: skip if it already exists.
  try { app.findCollectionByNameOrId("premix_course"); return } catch (_) {}

  const users = '@request.auth.id != "" && @request.auth.collectionName = "users"'
  const editors = users + ' && @request.auth.role != "viewer"'

  const collection = new Collection({
    type: "base",
    name: "premix_course",
    listRule: users,
    viewRule: users,
    createRule: editors,
    updateRule: editors,
    deleteRule: '@request.auth.collectionName = "users" && @request.auth.role = "admin"',
    fields: [
      { name: "title", type: "text", required: true, max: 300 },
      {
        name: "status", type: "select", maxSelect: 1,
        values: ["Shooting", "Intro Shoot", "1st Edit", "Edit Check", "Final Edit", "Ready to Upload"],
      },
      { name: "notes", type: "text", max: 200000 },
      { name: "sort_order", type: "number" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_premix_course_status ON premix_course (status)",
    ],
  })

  app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("premix_course")
  app.delete(collection)
})
