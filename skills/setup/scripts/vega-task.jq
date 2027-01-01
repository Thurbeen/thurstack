def is_vega:
  .metadata.name == "vega"
  or .metadata.labels["vega.fleet.dev/by"] == .metadata.name
  or ((.spec.brief // "") | startswith("You are VEGA"));

def has_vega_label: (.metadata.labels // {}) | keys | any(startswith("vega.fleet.dev/"));

if any(.[]; is_vega) then "task " + first(.[] | select(is_vega) | .metadata.name)
elif any(.[]; has_vega_label) then "unclear"
else "none" end
