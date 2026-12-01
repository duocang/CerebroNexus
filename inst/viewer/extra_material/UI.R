##----------------------------------------------------------------------------##
## Tab: Extra material
##----------------------------------------------------------------------------##
tab_extra_material <- tabItem(
  tabName = "extra_material",
  cerebroTableHeaderCSS("extra_material_table"),
  cerebroResultPage(
    "Extra material",
    "extra_material_select_category_and_content_UI",
    "extra_material_content_UI",
    "extra_material_info"
  )
)
