data:extend({
  { type = "int-setting", name = "fmm-spike-mult", setting_type = "startup",
    default_value = 1, minimum_value = 1, maximum_value = 10, order = "a" },
  { type = "string-setting", name = "fmm-spike-mode", setting_type = "startup",
    default_value = "normal", allowed_values = { "normal", "fast" }, order = "b" },
  { type = "bool-setting", name = "fmm-spike-flag", setting_type = "startup",
    default_value = false, order = "c" },
  { type = "int-setting", name = "fmm-spike-rt", setting_type = "runtime-global",
    default_value = 5, minimum_value = 0, maximum_value = 100, order = "d" },
})
