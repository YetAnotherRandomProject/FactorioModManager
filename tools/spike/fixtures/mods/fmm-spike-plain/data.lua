local gadget = table.deepcopy(data.raw["item"]["copper-plate"])
gadget.name = "fmm-spike-gadget"
gadget.order = "z[fmm-spike-gadget]"
data:extend({ gadget })
