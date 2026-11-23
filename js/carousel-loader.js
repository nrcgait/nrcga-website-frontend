// Front Page Loader
// Loads and displays carousel images from CSV or the API

function carouselEsc(value) {
    return window.NRCGA_safeDom ? window.NRCGA_safeDom.escapeHtml(value) : String(value ?? '');
}

function carouselSafeHref(value) {
    return window.NRCGA_safeDom ? window.NRCGA_safeDom.safeHref(value) : '#';
}

let carouselCurrentIndex = 0;
let carouselInterval = null;
let carouselData = []; // Store carousel data globally

async function loadCarousel() {
    try {
        let rawCarousel = null;
        if (window.NRCGA_API) {
            try {
                rawCarousel = await window.NRCGA_API.get('/carousel');
            } catch (e) {
                console.warn('Carousel API unavailable, falling back to CSV', e);
            }
        }
        if (!rawCarousel) {
            rawCarousel = await loadCSV('data/front-page-carousel.csv');
        }
        carouselData = rawCarousel.map(item => ({
            image_url: pickCsvField(item, 'image_url'),
            alt_text: pickCsvField(item, 'alt_text'),
            link_url: pickCsvField(item, 'link_url'),
            display_order: parseInt(pickCsvField(item, 'display_order'), 10) || 0,
            active: pickCsvField(item, 'active') === '1' ? 1 : 0
        }));

        // Get the carousel container
        const container = document.getElementById('nrcga-carousel');
        if (!container) {
            console.warn('Carousel container not found. Make sure #nrcga-carousel exists on the page.');
            return;
        }

        // Filter active images and sort by display_order
        const activeImages = carouselData
            .filter(item => item.active !== 0)
            .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

        if (activeImages.length === 0) {
            container.innerHTML = '<p style="text-align: center; padding: 2rem; color: var(--text-secondary);">No carousel images available.</p>';
            return;
        }

        // Generate carousel HTML
        const carouselHTML = generateCarouselHTML(activeImages);
        container.innerHTML = carouselHTML;
        bindCarouselControls(container);

        // Initialize carousel functionality
        initializeCarousel(activeImages.length);

    } catch (error) {
        console.error('Error loading carousel:', error);
    }
}

function generateCarouselHTML(images) {
    let trackHTML = '<div style="position: relative; overflow: hidden; border-radius: 12px;">';
    trackHTML += '<div class="carousel-track" style="display: flex; transition: transform 0.5s ease;">';

    images.forEach((image) => {
        const linkUrl = image.link_url && image.link_url.trim() !== '' ? carouselSafeHref(image.link_url) : '';
        const hasLink = linkUrl && linkUrl !== '#';
        const slideContainer = `
            <div style="width: 100%; flex-shrink: 0; display: flex; flex-direction: column; position: relative;">
                ${hasLink
                    ? `<a href="${carouselEsc(linkUrl)}" target="_blank" rel="noopener noreferrer" style="display: block; width: 100%; text-decoration: none; cursor: pointer; position: relative; z-index: 1;">`
                    : '<div style="display: block; width: 100%;">'
                }
                    <img 
                        src="${carouselEsc(image.image_url)}" 
                        alt="${carouselEsc(image.alt_text || 'Carousel image')}" 
                        style="width: 100%; height: 400px; object-fit: cover; display: block;"
                        loading="lazy"
                    >
                ${hasLink ? '</a>' : '</div>'}
                ${image.alt_text && image.alt_text.trim() !== '' 
                    ? `<div style="background: rgba(0,0,0,0.7); color: white; padding: 0.75rem 1rem; text-align: center; font-size: 0.9375rem; position: absolute; bottom: 0; left: 0; right: 0; z-index: 2;">${carouselEsc(image.alt_text)}</div>`
                    : ''
                }
            </div>
        `;
        
        trackHTML += slideContainer;
    });

    trackHTML += '</div>';

    // Navigation buttons
    if (images.length > 1) {
        trackHTML += `
            <button type="button" class="carousel-prev" 
                style="position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); 
                background: rgba(255,255,255,0.8); border: none; border-radius: 50%; 
                width: 40px; height: 40px; cursor: pointer; font-size: 1.5rem; z-index: 20;
                transition: background 0.3s ease;"
                aria-label="Previous image">‹</button>
            <button type="button" class="carousel-next" 
                style="position: absolute; right: 1rem; top: 50%; transform: translateY(-50%); 
                background: rgba(255,255,255,0.8); border: none; border-radius: 50%; 
                width: 40px; height: 40px; cursor: pointer; font-size: 1.5rem; z-index: 20;
                transition: background 0.3s ease;"
                aria-label="Next image">›</button>
        `;

        // Dots navigation - moved up to avoid caption overlap
        trackHTML += '<div class="carousel-dots" style="position: absolute; bottom: 3.5rem; left: 50%; transform: translateX(-50%); display: flex; gap: 0.5rem; z-index: 20;">';
        images.forEach((_, index) => {
            trackHTML += `
                <button type="button" class="carousel-dot" data-carousel-index="${index}"
                    style="width: 10px; height: 10px; border-radius: 50%; border: none; 
                    background: ${index === 0 ? 'white' : 'rgba(255,255,255,0.5)'}; 
                    cursor: pointer; transition: background 0.3s ease;"
                    aria-label="Go to slide ${index + 1}"></button>
            `;
        });
        trackHTML += '</div>';
    }

    trackHTML += '</div>';
    return trackHTML;
}

function bindCarouselControls(container) {
    if (!container) return;
    const prev = container.querySelector('.carousel-prev');
    const next = container.querySelector('.carousel-next');
    if (prev) {
        prev.addEventListener('click', carouselPrev);
        prev.addEventListener('mouseenter', () => { prev.style.background = 'rgba(255,255,255,0.95)'; });
        prev.addEventListener('mouseleave', () => { prev.style.background = 'rgba(255,255,255,0.8)'; });
    }
    if (next) {
        next.addEventListener('click', carouselNext);
        next.addEventListener('mouseenter', () => { next.style.background = 'rgba(255,255,255,0.95)'; });
        next.addEventListener('mouseleave', () => { next.style.background = 'rgba(255,255,255,0.8)'; });
    }
    container.querySelectorAll('.carousel-dot').forEach((dot) => {
        dot.addEventListener('click', () => {
            const index = Number(dot.getAttribute('data-carousel-index'));
            if (Number.isFinite(index)) carouselGoTo(index);
        });
    });
}

function initializeCarousel(imageCount) {
    // Reset current index
    carouselCurrentIndex = 0;

    // Start auto-play if more than one image
    if (imageCount > 1) {
        startCarouselAutoPlay();
    }
}

// Carousel navigation functions (global scope for onclick handlers)
function carouselNext() {
    if (carouselData.length === 0) return;
    const activeImages = carouselData
        .filter(item => item.active !== 0)
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    
    if (activeImages.length === 0) return;
    carouselCurrentIndex = (carouselCurrentIndex + 1) % activeImages.length;
    updateCarousel(activeImages.length);
}

function carouselPrev() {
    if (carouselData.length === 0) return;
    const activeImages = carouselData
        .filter(item => item.active !== 0)
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    
    if (activeImages.length === 0) return;
    carouselCurrentIndex = (carouselCurrentIndex - 1 + activeImages.length) % activeImages.length;
    updateCarousel(activeImages.length);
}

function carouselGoTo(index) {
    if (carouselData.length === 0) return;
    const activeImages = carouselData
        .filter(item => item.active !== 0)
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    
    if (index < 0 || index >= activeImages.length) return;
    carouselCurrentIndex = index;
    updateCarousel(activeImages.length);
}

function updateCarousel(imageCount) {
    const track = document.querySelector('.carousel-track');
    if (track) {
        track.style.transform = `translateX(-${carouselCurrentIndex * 100}%)`;
    }
    
    document.querySelectorAll('.carousel-dot').forEach((dot, i) => {
        if (dot) {
            dot.style.background = i === carouselCurrentIndex ? 'white' : 'rgba(255,255,255,0.5)';
        }
    });
}

function startCarouselAutoPlay() {
    // Clear existing interval
    if (carouselInterval) {
        clearInterval(carouselInterval);
    }
    
    // Start new interval (5 seconds)
    carouselInterval = setInterval(() => {
        carouselNext();
    }, 5000);
}

function stopCarouselAutoPlay() {
    if (carouselInterval) {
        clearInterval(carouselInterval);
        carouselInterval = null;
    }
}

// Pause on hover
document.addEventListener('DOMContentLoaded', () => {
    const carouselContainer = document.getElementById('nrcga-carousel');
    if (carouselContainer) {
        carouselContainer.addEventListener('mouseenter', stopCarouselAutoPlay);
        carouselContainer.addEventListener('mouseleave', () => {
            const activeImages = carouselData
                .filter(item => item.active !== 0)
                .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
            if (activeImages.length > 1) {
                startCarouselAutoPlay();
            }
        });
    }
});

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
    if (document.getElementById('nrcga-carousel')) {
        await loadCarousel();
    }
});

