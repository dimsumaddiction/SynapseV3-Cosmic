with open('src/themeloader.js', 'r') as f:
    text = f.read()

target = 'borderPatch.textContent = '
new_vars = '''borderPatch.textContent = 
              :root {
                  --hw-app-bg: ;
                  --hw-text-bg: ;
                  --hw-text-fg: ;
                  --hw-border-color: ;
                  --hw-btn-bg: ;
              }
'''
if target in text:
    text = text.replace(target, new_vars)
    with open('src/themeloader.js', 'w') as f:
        f.write(text)
    print('Patched themeloader.js')
else:
    print('Target not found')
