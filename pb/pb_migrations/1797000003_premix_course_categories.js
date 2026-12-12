/// <reference path="../pb_data/types.d.ts" />

// ADDITIVE ONLY: adds free-text `category` and `sub_category` to premix_course.
// Idempotent. Down removes only these two fields.
migrate((app) => {
  const c = app.findCollectionByNameOrId("premix_course")
  if (!c.fields.getByName("category")) c.fields.add(new TextField({ name: "category", max: 200 }))
  if (!c.fields.getByName("sub_category")) c.fields.add(new TextField({ name: "sub_category", max: 200 }))
  app.save(c)
}, (app) => {
  const c = app.findCollectionByNameOrId("premix_course")
  if (c.fields.getByName("category")) c.fields.removeByName("category")
  if (c.fields.getByName("sub_category")) c.fields.removeByName("sub_category")
  app.save(c)
})
