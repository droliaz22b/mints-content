/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE: user-editable stages for the Premix Course board.
//  1. Creates `premix_stages` (name / color / sort_order) and seeds the 6
//     default stages when empty.
//  2. Turns `premix_course.status` from a select into a free text field so any
//     stage name is allowed. PocketBase refuses an in-place field type change,
//     so: add a temp text field -> copy every record's value -> drop the old
//     field -> rename the temp field to `status` -> restore the status index.
// Idempotent. Touches only premix_stages and premix_course.status.

const DEFAULT_STAGES = [
  ["Shooting", "amber"], ["Intro Shoot", "yellow"], ["1st Edit", "orange"],
  ["Edit Check", "purple"], ["Final Edit", "sky"], ["Ready to Upload", "green"],
]
const STATUS_INDEX = "CREATE INDEX idx_premix_course_status ON premix_course (status)"

// Copy a Go slice (collection.indexes) into a plain JS array.
function toArray(list) {
  const out = []
  if (list) for (let i = 0; i < list.length; i++) out.push(list[i])
  return out
}

// Replace premix_course.status with `newField` (built by makeField(name)),
// copying values through `mapValue`. Keeps the status index.
function swapStatusField(app, makeField, mapValue) {
  const TMP = "status_migrating"
  let c = app.findCollectionByNameOrId("premix_course")

  // 1. add the temp field
  if (!c.fields.getByName(TMP)) {
    c.fields.add(makeField(TMP))
    app.save(c)
  }

  // 2. copy values record by record
  const records = app.findAllRecords("premix_course")
  for (const r of records) {
    r.set(TMP, mapValue(r.getString("status")))
    app.saveNoValidate(r)
  }

  // 3. drop the old field (and its index, which references the column)
  c = app.findCollectionByNameOrId("premix_course")
  c.indexes = toArray(c.indexes).filter((i) => !/idx_premix_course_status\b/.test(i))
  if (c.fields.getByName("status")) c.fields.removeByName("status")
  app.save(c)

  // 4. rename temp -> status and restore the index
  c = app.findCollectionByNameOrId("premix_course")
  c.fields.getByName(TMP).name = "status"
  c.indexes = toArray(c.indexes).concat([STATUS_INDEX])
  app.save(c)
}

migrate((app) => {
  const users = '@request.auth.id != "" && @request.auth.collectionName = "users"'
  const editors = users + ' && @request.auth.role != "viewer"'

  // ── premix_stages ──
  let stages
  try {
    stages = app.findCollectionByNameOrId("premix_stages")
  } catch (_) {
    stages = new Collection({
      type: "base",
      name: "premix_stages",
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
        "CREATE UNIQUE INDEX idx_premix_stages_name ON premix_stages (name)",
      ],
    })
    app.save(stages)
  }

  if (app.countRecords("premix_stages") === 0) {
    DEFAULT_STAGES.forEach(([name, color], i) => {
      const r = new Record(stages)
      r.set("name", name)
      r.set("color", color)
      r.set("sort_order", (i + 1) * 1000)
      app.save(r)
    })
  }

  // ── premix_course.status: select -> text ──
  const c = app.findCollectionByNameOrId("premix_course")
  const status = c.fields.getByName("status")
  if (status && status.type() === "select") {
    swapStatusField(app, (name) => new TextField({ name, max: 100 }), (v) => v)
  }
}, (app) => {
  // Best-effort revert: status back to the original select. Values that are not
  // one of the 6 defaults (custom stages) become empty.
  try {
    const c = app.findCollectionByNameOrId("premix_course")
    const status = c.fields.getByName("status")
    if (status && status.type() !== "select") {
      const values = DEFAULT_STAGES.map((s) => s[0])
      swapStatusField(
        app,
        (name) => new SelectField({ name, maxSelect: 1, values }),
        (v) => (values.includes(v) ? v : ""),
      )
    }
  } catch (_) {}

  try {
    app.delete(app.findCollectionByNameOrId("premix_stages"))
  } catch (_) {}
})
