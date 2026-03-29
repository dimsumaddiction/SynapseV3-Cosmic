import re

with open('src/themeloader.js', 'r', encoding='utf-8') as f:
    text = f.read()

# Let's fix the mess
def fix_func(m):
    return """borderPatch.textContent = `
              :root {
                  --hw-app-bg: ${c.bg};
                  --hw-text-bg: ${c.textbox};
                  --hw-text-fg: ${c.fg};
                  --hw-border-color: ${c.border};
                  --hw-btn-bg: ${c.btn};
              }
              .sidebar.border-l"""

text = re.sub(r'borderPatch\.textContent[\s\S]*?\.sidebar\.border-l', fix_func, text)

with open('src/themeloader.js', 'w', encoding='utf-8') as f:
    f.write(text)
print("Done")
