-- Le prototype depend des reglages startup : un reglage different donne un autre data.raw.
local mult = settings.startup["fmm-spike-mult"].value
local chest = data.raw["container"]["iron-chest"]
chest.inventory_size = 32 * mult
if settings.startup["fmm-spike-mode"].value == "fast" then
  data.raw["transport-belt"]["transport-belt"].speed = 0.0625
end
