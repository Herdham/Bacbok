#!/bin/sh
# Run ONCE from the usmo/frontend folder:  sh restyle.sh
set -e
cd src

# 1. Error messages use the error colour (not the brand red)
grep -rl '{error}' . | xargs sed -i '/{error}/ s/text-usmo-red/text-usmo-error/g'

# 2. The Log Out row is a danger action
sed -i 's/danger ? "text-usmo-red"/danger ? "text-usmo-error"/' components/SettingsRow.jsx

# 3. All other red TEXT (links, tags, active tab) uses the lighter, readable accent red
grep -rl 'text-usmo-red' . | xargs sed -i 's/text-usmo-red/text-usmo-accent/g'

# 4. Text fields use the input background
sed -i 's/bg-usmo-surface/bg-usmo-field/g' components/Input.jsx components/PhoneInput.jsx components/CodeInput.jsx

# 5. Wine outlines on method cards and the outlined button, red glow on the main button
sed -i 's/rounded-usmo border border-usmo-line bg-usmo-surface p-4/rounded-usmo border border-usmo-border bg-usmo-surface p-4/' components/MethodCard.jsx
sed -i 's/"border border-usmo-line text-usmo-text hover:bg-usmo-raised"/"border border-usmo-border text-usmo-text hover:bg-usmo-raised"/' components/Button.jsx
sed -i 's/text-white hover:brightness-110 active:brightness-90"/text-white shadow-red hover:brightness-110 active:brightness-90"/' components/Button.jsx

# 6. Background glow follows the theme colour
sed -i 's/rgba(229,23,63,0.35)/rgb(var(--primary) \/ 0.28)/' components/Screen.jsx

# 7. The new logo file is transparent, so the blend trick is no longer needed
sed -i 's/mix-blend-screen //' components/Logo.jsx

echo "Restyle done."
