use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use headless_chrome::types::PrintToPdfOptions;

#[derive(Clone, serde::Serialize)]
pub struct ExportProgress {
    pub stage: String,
    pub percent: u8,
    pub cancellable: bool,
}

/// Escape HTML entities in a string
fn escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#039;")
}

/// Export markdown content as HTML
pub fn export_html(
    content: &str,
    current_theme: &str,
    title: &str,
    theme_css: HashMap<String, String>,
) -> Result<String, String> {
    // Sanitize title for use in HTML
    let safe_title = escape_html(title);

    // For now, we'll pass the markdown content as-is and let the frontend handle rendering
    // The frontend will use markdown-it and DOMPurify for proper rendering and sanitization

    // Get theme CSS files
    let base_css = theme_css.get("base").ok_or("Base CSS not found")?;
    let default_css = theme_css.get("default").ok_or("Default theme CSS not found")?;
    let cobalt_css = theme_css.get("cobalt").ok_or("Cobalt theme CSS not found")?;
    let sage_css = theme_css.get("sage").ok_or("Sage theme CSS not found")?;

    // Validate theme
    let valid_theme = match current_theme {
        "default" | "cobalt" | "sage" => current_theme,
        _ => "default",
    };

    // Escape markdown content for JSON embedding
    let escaped_content = content
        .replace('\\', "\\\\")
        .replace('`', "\\`")
        .replace('$', "\\$");

    // Build HTML template with embedded markdown content
    let html = format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{}</title>
    <style>{}</style>
    <style>{}</style>
    <style>{}</style>
    <style>{}</style>
    <style>
        /* Scroll to top button styles */
        .scroll-to-top-button {{
            position: fixed;
            bottom: 24px;
            right: 24px;
            width: 44px;
            height: 44px;
            display: flex;
            align-items: center;
            justify-content: center;
            background-color: #ffffff;
            border: 1px solid #d0d0d0;
            border-radius: 50%;
            color: #333;
            cursor: pointer;
            opacity: 0.4;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
            transition: opacity 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
            z-index: 1000;
        }}

        .scroll-to-top-button:hover {{
            opacity: 1;
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        }}

        .scroll-to-top-button:active {{
            transform: translateY(0);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
        }}

        @media (prefers-color-scheme: dark) {{
            .scroll-to-top-button {{
                background-color: #2a2a2a;
                border-color: #404040;
                color: #e5e5e5;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            }}

            .scroll-to-top-button:hover {{
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
            }}

            .scroll-to-top-button:active {{
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            }}
        }}
    </style>
    <script src="https://cdn.jsdelivr.net/npm/markdown-it@14.0.0/dist/markdown-it.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/dompurify@3.0.8/dist/purify.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/prism.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-javascript.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-typescript.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-jsx.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-tsx.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-python.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-rust.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-java.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-css.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-bash.min.js"></script>
</head>
<body data-theme="{}">
    <div class="theme-switcher">
        <select class="theme-select" id="theme-select">
            <option value="default">Default</option>
            <option value="cobalt">Cobalt</option>
            <option value="sage">Sage</option>
        </select>
    </div>
    <div id="markdown-content" class="markdown-body theme-{}"></div>
    <button id="scroll-to-top-button" class="scroll-to-top-button" style="display: none;" aria-label="Scroll to top" title="Scroll to top">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="19" x2="12" y2="5" />
            <polyline points="5 12 12 5 19 12" />
        </svg>
    </button>
    <script>
        const markdownContent = `{}`;

        // Initialize markdown-it
        const md = window.markdownit({{
            html: false,
            linkify: true,
            typographer: true,
            breaks: false,
            highlight: function (str, lang) {{
                if (lang && window.Prism && window.Prism.languages[lang]) {{
                    try {{
                        return window.Prism.highlight(str, window.Prism.languages[lang], lang);
                    }} catch (__) {{}}
                }}
                return '';
            }}
        }});

        // Render markdown
        const rendered = md.render(markdownContent);

        // Sanitize with DOMPurify
        const sanitized = DOMPurify.sanitize(rendered, {{
            ALLOWED_TAGS: [
                'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
                'p', 'br', 'hr', 'div', 'span',
                'strong', 'em', 'b', 'i', 'u', 's', 'mark', 'code', 'pre',
                'ul', 'ol', 'li',
                'a', 'img',
                'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
            ],
            ALLOWED_ATTR: [
                'href', 'title', 'target', 'rel',
                'class', 'id',
                'src', 'alt', 'width', 'height',
            ],
            FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
            FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
        }});

        // Insert sanitized content
        document.getElementById('markdown-content').innerHTML = sanitized;

        // Set initial theme select value
        document.getElementById('theme-select').value = '{}';

        // Theme switcher logic
        const themeSelect = document.getElementById('theme-select');
        const body = document.body;
        const content = document.getElementById('markdown-content');

        themeSelect.addEventListener('change', (e) => {{
            const theme = e.target.value;
            body.setAttribute('data-theme', theme);
            content.className = 'markdown-body theme-' + theme;
        }});

        // Scroll to top button logic
        const scrollToTopButton = document.getElementById('scroll-to-top-button');

        // Track scroll position to show/hide button
        window.addEventListener('scroll', () => {{
            if (window.scrollY > 200) {{
                scrollToTopButton.style.display = 'flex';
            }} else {{
                scrollToTopButton.style.display = 'none';
            }}
        }});

        // Handle scroll to top on click
        scrollToTopButton.addEventListener('click', () => {{
            window.scrollTo({{
                top: 0,
                behavior: 'smooth'
            }});
        }});
    </script>
</body>
</html>"#,
        safe_title,
        base_css,
        default_css,
        cobalt_css,
        sage_css,
        valid_theme,
        valid_theme,
        escaped_content,
        valid_theme
    );

    Ok(html)
}

/// Export pre-rendered HTML as PDF using headless Chrome
pub fn export_pdf_from_html(
    rendered_html: &str,
    output_path: &Path,
    app_handle: AppHandle,
    cancel_token: Arc<AtomicBool>,
) -> Result<(), String> {
    use headless_chrome::{Browser, LaunchOptions};
    use std::io::Write;

    // Check for cancellation
    if cancel_token.load(Ordering::Relaxed) {
        return Err("Export cancelled".to_string());
    }

    // Emit progress: Creating temp file
    app_handle
        .emit(
            "export://progress",
            ExportProgress {
                stage: "Preparing document".to_string(),
                percent: 10,
                cancellable: true,
            },
        )
        .map_err(|e| format!("Failed to emit progress: {}", e))?;

    // Create temp HTML file with .html extension
    let mut temp_file = tempfile::Builder::new()
        .suffix(".html")
        .tempfile()
        .map_err(|e| format!("Failed to create temp file: {}", e))?;

    println!("Created temp file at: {:?}", temp_file.path());

    // Write the pre-rendered HTML directly to the temp file
    // No JavaScript execution needed - the HTML is already complete
    temp_file
        .write_all(rendered_html.as_bytes())
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    // Flush to ensure all data is written before Chrome reads it
    temp_file
        .flush()
        .map_err(|e| format!("Failed to flush temp file: {}", e))?;

    let temp_path = temp_file.path().to_string_lossy().to_string();

    // Check for cancellation
    if cancel_token.load(Ordering::Relaxed) {
        return Err("Export cancelled".to_string());
    }

    // Emit progress: Preparing export
    app_handle
        .emit(
            "export://progress",
            ExportProgress {
                stage: "Preparing export".to_string(),
                percent: 30,
                cancellable: true,
            },
        )
        .map_err(|e| format!("Failed to emit progress: {}", e))?;

    // Always create a fresh browser instance to avoid connection issues
    println!("Launching new browser instance for PDF export");
    let browser = Arc::new(Browser::new(LaunchOptions {
        headless: true,
        enable_gpu: false,
        sandbox: false,
        ..Default::default()
    })
    .map_err(|e| format!("Failed to launch Chrome: {}. Make sure Chrome/Chromium is installed.", e))?);

    // Check for cancellation
    if cancel_token.load(Ordering::Relaxed) {
        return Err("Export cancelled".to_string());
    }

    // Emit progress: Rendering content
    app_handle
        .emit(
            "export://progress",
            ExportProgress {
                stage: "Rendering content".to_string(),
                percent: 50,
                cancellable: true,
            },
        )
        .map_err(|e| format!("Failed to emit progress: {}", e))?;

    // Open a new tab
    println!("Opening new browser tab");
    let tab = browser
        .new_tab()
        .map_err(|e| format!("Failed to create new tab: {}", e))?;

    // Navigate to temp file
    let file_url = format!("file://{}", temp_path);
    println!("Navigating to: {}", file_url);
    tab.navigate_to(&file_url)
        .map_err(|e| format!("Failed to navigate: {}", e))?;

    println!("Waiting for page to load");
    // Wait for page to load
    tab.wait_until_navigated()
        .map_err(|e| format!("Failed to wait for navigation: {}", e))?;

    println!("Page loaded, ready to generate PDF");

    // Give a small amount of time for any CSS to finish rendering
    // This is much shorter than before since we don't need to wait for JavaScript
    std::thread::sleep(std::time::Duration::from_millis(200));

    // Check for cancellation
    if cancel_token.load(Ordering::Relaxed) {
        return Err("Export cancelled".to_string());
    }

    // Emit progress: Generating PDF
    app_handle
        .emit(
            "export://progress",
            ExportProgress {
                stage: "Generating PDF".to_string(),
                percent: 70,
                cancellable: false,
            },
        )
        .map_err(|e| format!("Failed to emit progress: {}", e))?;

    // Generate PDF
    let pdf_options = PrintToPdfOptions {
        landscape: Some(false),
        display_header_footer: Some(false),
        print_background: Some(true),
        scale: Some(1.0),
        paper_width: Some(8.5),  // Letter size
        paper_height: Some(11.0),
        margin_top: Some(0.5),
        margin_bottom: Some(0.5),
        margin_left: Some(0.5),
        margin_right: Some(0.5),
        page_ranges: None,
        ignore_invalid_page_ranges: None,
        header_template: None,
        footer_template: None,
        prefer_css_page_size: Some(false),
        transfer_mode: None,
        generate_document_outline: Some(false),
        generate_tagged_pdf: Some(false),
    };

    let pdf_data = tab
        .print_to_pdf(Some(pdf_options))
        .map_err(|e| format!("Failed to generate PDF: {}", e))?;

    // Emit progress: Writing file
    app_handle
        .emit(
            "export://progress",
            ExportProgress {
                stage: "Writing file".to_string(),
                percent: 90,
                cancellable: false,
            },
        )
        .map_err(|e| format!("Failed to emit progress: {}", e))?;

    // Write PDF to output file
    println!("Writing PDF to: {:?}", output_path);
    fs::write(output_path, pdf_data)
        .map_err(|e| format!("Failed to write PDF file: {}", e))?;

    println!("PDF export completed successfully");
    Ok(())
}
