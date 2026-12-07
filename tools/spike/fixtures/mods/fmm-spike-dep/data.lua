local widget = table.deepcopy(data.raw["item"]["iron-plate"])
widget.name = "fmm-spike-widget"
widget.order = "z[fmm-spike-widget]"
data:extend({ widget })
