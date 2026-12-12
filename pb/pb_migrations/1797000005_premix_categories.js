/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE: managed category list for the Premix Course board.
// Creates `premix_categories` (name / color / sort_order) and, when empty, seeds
// one record per distinct non-empty premix_course.category (trimmed), ordered by
// first appearance in the cards (sort_order, then title). Cards keep storing the
// category NAME as text in premix_course.category — that field is untouched.
// Idempotent. Down deletes only premix_categories.

migrate((app) => {
  const users = '@request.auth.id != "" && @request.auth.collectionName = "users"'
  const editors = users + ' && @request.auth.role != "viewer"'

  let cats
  try {
    cats = app.findCollectionByNameOrId("premix_categories")
  } catch (_) {
    cats = new Collection({
      type: "base",
      name: "premix_categories",
      listRule: users,
      viewRule: users,
      createRule: editors,
      updateRule: editors,
      deleteRule: editors,
      fields: [
        { name: "name", type: "text", required: true, max: 100 },
        { name: "color", type: "text", max: 30 },
        { name: "sort_order", type: "number" },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_premix_categories_name ON premix_categories (name)",
      ],
    })
    app.save(cats)
  }

  if (app.countRecords("premix_categories") === 0) {
    let cards = []
    try {
      cards = app.findAllRecords("premix_course")
    } catch (_) {}

    const rows = cards.map((r) => ({
      sort: r.getFloat("sort_order"),
      title: r.getString("title"),
      category: r.getString("category").trim(),
    }))
    rows.sort((a, b) => (a.sort - b.sort) || a.title.localeCompare(b.title))

    const seen = {}
    const names = []
    for (const row of rows) {
      const name = row.category.slice(0, 100) // field max; card values are max 200
      if (!name || seen[name]) continue
      seen[name] = true
      names.push(name)
    }

    names.forEach((name, i) => {
      const r = new Record(cats)
      r.set("name", name)
      r.set("color", "gray")
      r.set("sort_order", (i + 1) * 1000)
      app.save(r)
    })
  }
}, (app) => {
  try {
    app.delete(app.findCollectionByNameOrId("premix_categories"))
  } catch (_) {}
})
