const APPS_SCRIPT_URL = '';

const navToggle = document.querySelector('.nav-toggle');
const mainNav = document.querySelector('.main-nav');
const yearNode = document.getElementById('year');

if (yearNode) {
  yearNode.textContent = new Date().getFullYear();
}

const heroSlides = [...document.querySelectorAll('.hero-slide')];

if (heroSlides.length > 1) {
  const slideTransitionDurationMs = 700;
  let activeHeroSlideIndex = heroSlides.findIndex((slide) => slide.classList.contains('is-active'));
  let heroSlideTimeout;
  let isHeroTransitioning = false;

  const advanceHeroSlide = () => {
    if (isHeroTransitioning || activeHeroSlideIndex < 0) {
      return;
    }

    window.clearTimeout(heroSlideTimeout);
    isHeroTransitioning = true;
    const outgoingSlide = heroSlides[activeHeroSlideIndex];
    const nextHeroSlideIndex = (activeHeroSlideIndex + 1) % heroSlides.length;
    const incomingSlide = heroSlides[nextHeroSlideIndex];
    const outgoingVideo = outgoingSlide.querySelector('video');

    outgoingVideo?.pause();
    outgoingSlide.setAttribute('aria-hidden', 'true');
    outgoingSlide.classList.remove('is-active');
    outgoingSlide.classList.add('is-exiting');
    incomingSlide.hidden = false;
    incomingSlide.setAttribute('aria-hidden', 'false');
    incomingSlide.classList.add('is-resetting');
    void incomingSlide.offsetWidth;
    incomingSlide.classList.remove('is-resetting');

    window.requestAnimationFrame(() => {
      incomingSlide.classList.add('is-active');
      window.setTimeout(() => {
        outgoingSlide.classList.add('is-resetting');
        outgoingSlide.classList.remove('is-exiting');
        void outgoingSlide.offsetWidth;
        outgoingSlide.classList.remove('is-resetting');
        outgoingSlide.hidden = true;
        if (outgoingVideo?.readyState >= 1) {
          outgoingVideo.currentTime = 0;
        }

        activeHeroSlideIndex = nextHeroSlideIndex;
        isHeroTransitioning = false;
        activateHeroSlide();
      }, slideTransitionDurationMs);
    });
  };

  const activateHeroSlide = () => {
    const activeSlide = heroSlides[activeHeroSlideIndex];
    const video = activeSlide.querySelector('video');

    if (video) {
      const handleVideoEnded = () => {
        video.removeEventListener('error', handleVideoError);
        advanceHeroSlide();
      };
      const handleVideoError = () => {
        console.error('Could not load the homepage hero video.', video.error);
        video.removeEventListener('ended', handleVideoEnded);
        advanceHeroSlide();
      };

      video.addEventListener('ended', handleVideoEnded, { once: true });
      video.addEventListener('error', handleVideoError, { once: true });
      video.play().catch((error) => {
        console.error('Could not play the homepage hero video.', error);
        video.removeEventListener('ended', handleVideoEnded);
        video.removeEventListener('error', handleVideoError);
        advanceHeroSlide();
      });
      return;
    }

    const image = activeSlide.querySelector('img');
    if (image && !image.complete) {
      image.addEventListener('load', activateHeroSlide, { once: true });
      image.addEventListener('error', () => {
        console.error('Could not load a homepage hero image.', image.currentSrc);
        advanceHeroSlide();
      }, { once: true });
      return;
    }
    if (image && image.naturalWidth === 0) {
      console.error('Could not load a homepage hero image.', image.currentSrc);
      advanceHeroSlide();
      return;
    }

    const durationMs = Number(activeSlide.dataset.durationMs);
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      console.error('A homepage hero slide duration is invalid.', activeSlide);
      return;
    }
    heroSlideTimeout = window.setTimeout(advanceHeroSlide, durationMs);
  };

  if (activeHeroSlideIndex < 0) {
    console.error('The homepage hero has no active slide.');
  } else {
    activateHeroSlide();
  }
}

const homeScrollCue = document.getElementById('homeScrollCue');
if (homeScrollCue) {
  const updateScrollCueVisibility = () => {
    const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
    homeScrollCue.hidden = scrollableHeight <= 0 || window.scrollY >= scrollableHeight - 24;
  };

  window.addEventListener('scroll', updateScrollCueVisibility, { passive: true });
  window.addEventListener('resize', updateScrollCueVisibility);
  updateScrollCueVisibility();
}

if (navToggle && mainNav) {
  navToggle.addEventListener('click', () => {
    const isOpen = mainNav.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(isOpen));
  });

  mainNav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mainNav.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    });
  });
}

const parseProductPrice = (priceText) => {
  const numericPrice = String(priceText || '').replace(/[^\d.]/g, '');
  const price = Number(numericPrice);
  return numericPrice && Number.isFinite(price) ? price : null;
};

let managedStorePromise;
let refreshFrameSizes = () => {};

const requestAppsScript = (params, timeoutMs = 12000) => new Promise((resolve, reject) => {
  if (!APPS_SCRIPT_URL) {
    reject(new Error('Google Apps Script URL is not configured.'));
    return;
  }

  const callbackName = `thangamJsonp${Date.now()}${Math.random().toString(36).slice(2)}`;
  const script = document.createElement('script');
  const timeout = window.setTimeout(() => {
    cleanup();
    reject(new Error('The Google Apps Script request timed out.'));
  }, timeoutMs);

  const cleanup = () => {
    window.clearTimeout(timeout);
    delete window[callbackName];
    script.remove();
  };

  window[callbackName] = (response) => {
    cleanup();
    if (!response || response.ok !== true) {
      reject(new Error(response?.error || 'Google Apps Script returned an invalid response.'));
      return;
    }
    resolve(response);
  };

  script.onerror = () => {
    cleanup();
    reject(new Error('Could not reach the Google Apps Script web app.'));
  };

  const url = new URL(APPS_SCRIPT_URL);
  Object.entries({ ...params, callback: callbackName }).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  script.src = url.href;
  document.head.append(script);
});

const loadManagedStore = () => {
  if (!APPS_SCRIPT_URL) {
    return Promise.resolve(null);
  }
  if (!managedStorePromise) {
    managedStorePromise = requestAppsScript({ action: 'catalogue' });
  }
  return managedStorePromise;
};

const defaultPhotoFramePriceList = [
  { size: '6x4', label: '6 × 4 in', prices: { '1': 200 } },
  { size: '8x6', label: '8 × 6 in', prices: { '1': 350 } },
  { size: '10x8', label: '10 × 8 in', prices: { '1': 450 } },
  { size: '12x8', label: '12 × 8 in', prices: { '1': 550, '1.5': 650 } },
  { size: '12x10', label: '12 × 10 in', prices: { '1': 650, '1.5': 750 } },
  { size: '10x15', label: '10 × 15 in', prices: { '1': 750, '1.5': 850 } },
  { size: '12x15', label: '12 × 15 in', prices: { '1': 850, '1.5': 950 } },
  { size: '12x18', label: '12 × 18 in', prices: { '1': 1100, '1.5': 1300, '2': 1500 } },
  { size: '16x20', label: '16 × 20 in', prices: { '1': 1400, '1.5': 1600, '2': 1800 } },
  { size: '16x24', label: '16 × 24 in', prices: { '1': 1800, '1.5': 2000, '2': 2200 } },
  { size: '20x24', label: '20 × 24 in', prices: { '1': 2200, '1.5': 2400, '2': 2700 } },
  { size: '20x30', label: '20 × 30 in', prices: { '1': 2700, '1.5': 3000, '2': 3400 } },
  { size: '24x30', label: '24 × 30 in', prices: { '1': 3000, '1.5': 3300, '2': 3600 } },
  { size: '24x36', label: '24 × 36 in', prices: { '1': 3300, '1.5': 3600, '2': 3900 } },
  { size: '24x48', label: '24 × 48 in', prices: { '1': 4000, '1.5': 4600, '2': 5500 } }
];

let photoFramePriceList = defaultPhotoFramePriceList;

const mapManagedProducts = (products) => {
  const categories = new Map();
  products.forEach((product) => {
    if (!product.categoryId || !product.categoryName || !product.id || !product.name) {
      return;
    }

    if (!categories.has(product.categoryId)) {
      categories.set(product.categoryId, {
        id: product.categoryId,
        title: product.categoryName,
        products: []
      });
    }
    categories.get(product.categoryId).products.push({
      ...product,
      price: product.price === null || product.price === '' || !Number.isFinite(Number(product.price))
        ? null
        : Number(product.price),
      alt: product.name
    });
  });
  return [...categories.values()];
};

const applyManagedFramePrices = (rows) => {
  const frames = new Map();
  rows.forEach(({ size, label, thickness, price }) => {
    if (!size || !Number.isFinite(Number(price)) || Number(price) < 0) {
      return;
    }
    if (!frames.has(size)) {
      frames.set(size, { size, label, prices: {} });
    }
    frames.get(size).prices[String(thickness)] = Number(price);
  });
  if (frames.size) {
    photoFramePriceList = [...frames.values()];
    refreshFrameSizes();
  }
};

const createAddToCartButton = (product, className = '') => {
  const button = document.createElement('button');
  button.className = `add-to-cart-button ${className}`.trim();
  button.type = 'button';
  button.textContent = 'Add to cart';
  button.dataset.productId = product.id;
  button.dataset.productName = product.name;
  button.dataset.productImage = product.image || '';
  button.dataset.productPrice = product.price ?? '';
  return button;
};

const homeProductsGrid = document.getElementById('homeProductsGrid');
const homeCategoryFilters = document.getElementById('homeCategoryFilters');

if (homeProductsGrid && homeCategoryFilters) {
  const shuffle = (items) => {
    const shuffledItems = [...items];
    for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffledItems[index], shuffledItems[randomIndex]] = [shuffledItems[randomIndex], shuffledItems[index]];
    }
    return shuffledItems;
  };

  const readPublishedCatalog = async () => {
    const response = await fetch('products.html?v=20261217-category-order-pricing');
    if (!response.ok) {
      throw new Error(`Could not load the published catalogue (${response.status}).`);
    }

    const catalogDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
    const categories = [...catalogDocument.querySelectorAll('.catalog-category')]
      .map((category) => ({
        id: category.id,
        title: category.querySelector('h2')?.textContent.trim() || 'Gift',
        products: [...category.querySelectorAll('.catalog-product-card')].map((card) => {
          const image = card.querySelector('.catalog-product-image');
          const serial = card.querySelector('.product-serial')?.textContent.trim() || '';
          const name = card.querySelector('.catalog-product-details h3')?.textContent.trim() || '';
          const priceText = card.querySelector('.product-price strong')?.textContent.trim() || '';

          return {
            id: serial,
            categoryId: category.id,
            name,
            price: parseProductPrice(priceText),
            image: image ? new URL(image.getAttribute('src'), response.url).href : '',
            alt: image?.getAttribute('alt') || name
          };
        })
      }))
      .filter((category) => category.products.length > 0);
    return { categories };
  };

  const getCatalogData = async () => {
    try {
      const managedStore = await loadManagedStore();
      if (managedStore?.products?.length) {
        return { categories: mapManagedProducts(managedStore.products) };
      }
      return await readPublishedCatalog();
    } catch (error) {
      console.error('Could not load the managed catalogue; using the published catalogue instead.', error);
      try {
        return await readPublishedCatalog();
      } catch (fallbackError) {
        console.error('Could not load the published product catalogue.', fallbackError);
        return { categories: [] };
      }
    }
  };

  const renderHomeProducts = (products) => {
    homeProductsGrid.replaceChildren();
    homeProductsGrid.setAttribute('aria-busy', 'false');

    if (!products.length) {
      const emptyState = document.createElement('p');
      emptyState.textContent = 'Products will appear here as the catalogue grows.';
      homeProductsGrid.append(emptyState);
      return;
    }

    products.forEach((product) => {
      const card = document.createElement('article');
      card.className = 'home-product-card';

      const info = document.createElement('div');
      info.className = 'home-product-info';
      const productId = document.createElement('span');
      productId.className = 'home-product-id';
      productId.textContent = product.id;
      const name = document.createElement('h3');
      name.textContent = product.name;

      info.append(productId, name, createAddToCartButton(product, 'home-product-add'));
      if (product.image) {
        const imageFrame = document.createElement('div');
        imageFrame.className = 'home-product-image';
        const image = document.createElement('img');
        image.src = product.image;
        image.alt = product.alt || product.name;
        image.loading = 'lazy';
        imageFrame.append(image);
        card.append(imageFrame);
      }
      card.append(info);
      homeProductsGrid.append(card);
    });
  };

  const setActiveTab = (activeTab) => {
    document.querySelectorAll('.home-products-tab').forEach((tab) => {
      const isActive = tab === activeTab;
      tab.classList.toggle('is-active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });
  };

  const renderCollection = async () => {
    const { categories } = await getCatalogData();
    const featuredProducts = [];
    const remainingProducts = [];

    categories.forEach((category) => {
      const selectedFeatured = category.products.filter((product) => product.featured);
      const categoryProducts = shuffle(category.products);
      const featuredForCategory = selectedFeatured.length ? selectedFeatured : categoryProducts.slice(0, 2);
      featuredProducts.push(...featuredForCategory);
      remainingProducts.push(...category.products.filter((product) => !featuredForCategory.includes(product)));
    });

    const featured = shuffle([
      ...featuredProducts.slice(0, 18),
      ...shuffle(remainingProducts).slice(0, Math.max(0, 18 - featuredProducts.length))
    ]);

    const filterButtons = [{ id: 'all', title: 'All gifts' }, ...categories.map(({ id, title }) => ({ id, title }))];
    filterButtons.forEach((filter, index) => {
      const button = document.createElement('button');
      button.className = `home-category-filter${index === 0 ? ' is-active' : ''}`;
      button.type = 'button';
      button.textContent = filter.title;
      button.setAttribute('aria-pressed', String(index === 0));
      button.addEventListener('click', () => {
        homeCategoryFilters.querySelectorAll('.home-category-filter').forEach((item) => {
          const isActive = item === button;
          item.classList.toggle('is-active', isActive);
          item.setAttribute('aria-pressed', String(isActive));
        });
        renderHomeProducts(filter.id === 'all' ? featured : categories.find((category) => category.id === filter.id)?.products || []);
      });
      homeCategoryFilters.append(button);
    });

    document.querySelectorAll('.home-products-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        setActiveTab(tab);
        const showCategories = tab.dataset.view === 'categories';
        homeCategoryFilters.hidden = !showCategories;
        renderHomeProducts(featured);
      });
    });

    renderHomeProducts(featured);
  };

  renderCollection();
}

const catalogPage = document.querySelector('.catalog');
const renderManagedCatalog = (products) => {
  if (!catalogPage || !products.length) {
    return;
  }

  const groupedProducts = mapManagedProducts(products);
  const existingCategories = new Map(
    [...catalogPage.querySelectorAll('.catalog-category')].map((section) => [section.id, section])
  );
  const categoryNav = catalogPage.querySelector('.catalog-nav');
  const visibleCategoryIds = new Set(['photo-frames']);

  groupedProducts.forEach((category) => {
    let section = existingCategories.get(category.id);
    if (!section) {
      section = document.createElement('section');
      section.className = 'catalog-category';
      section.id = category.id;
      const heading = document.createElement('div');
      heading.className = 'catalog-heading';
      const titleWrap = document.createElement('div');
      const title = document.createElement('h2');
      title.id = `${category.id}-title`;
      title.textContent = category.title;
      titleWrap.append(title);
      heading.append(titleWrap);
      const list = document.createElement('div');
      list.className = 'catalog-product-list';
      section.append(heading, list);
      catalogPage.append(section);

      const link = document.createElement('a');
      link.href = `#${category.id}`;
      link.textContent = category.title;
      categoryNav?.append(link);
      existingCategories.set(category.id, section);
    }

    visibleCategoryIds.add(category.id);
    const heading = section.querySelector('.catalog-heading h2');
    if (heading) {
      heading.textContent = category.title;
    }
    let list = section.querySelector('.catalog-product-list, .mug-product-list');
    if (!list) {
      list = document.createElement('div');
      list.className = 'catalog-product-list';
      section.append(list);
    }
    list.replaceChildren(...category.products.map((product) => {
      const card = document.createElement('article');
      card.className = 'catalog-product-card';
      const imageUrl = (() => {
        try {
          const url = new URL(product.image, window.location.href);
          return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
        } catch (error) {
          return '';
        }
      })();
      if (imageUrl) {
        const image = document.createElement('img');
        image.className = 'catalog-product-image';
        image.src = imageUrl;
        image.alt = product.alt || product.name;
        image.loading = 'lazy';
        image.width = 800;
        image.height = 800;
        card.append(image);
      }

      const details = document.createElement('div');
      details.className = 'catalog-product-details';
      const serial = document.createElement('p');
      serial.className = 'product-serial';
      serial.textContent = product.id;
      const name = document.createElement('h3');
      name.textContent = product.name;
      const description = document.createElement('p');
      description.textContent = product.description || '';
      const price = document.createElement('p');
      price.className = 'product-price';
      const priceValue = document.createElement('strong');
      if (Number.isFinite(product.price)) {
        const priceLabel = document.createElement('span');
        priceLabel.textContent = 'Price';
        priceValue.textContent = `₹${product.price}`;
        price.append(priceLabel, priceValue);
      } else {
        priceValue.textContent = 'Enquire for pricing';
        price.append(priceValue);
      }
      details.append(serial, name, description, price);
      details.append(createAddToCartButton(product));
      card.append(details);
      return card;
    }));
  });

  existingCategories.forEach((section, id) => {
    if (id !== 'photo-frames') {
      section.hidden = !visibleCategoryIds.has(id);
    }
  });
  categoryNav?.querySelectorAll('a').forEach((link) => {
    const categoryId = link.getAttribute('href')?.slice(1);
    link.hidden = categoryId !== 'photo-frames' && !visibleCategoryIds.has(categoryId);
  });

  applyCatalogSearch();
};

const applyCatalogSearch = () => {
  const term = new URLSearchParams(window.location.search).get('search')?.toLowerCase() || '';
  const products = [...document.querySelectorAll('.catalog-product-card')];
  let visibleCount = 0;

  products.forEach((product) => {
    const categoryIsHidden = product.closest('.catalog-category')?.hidden;
    const matches = !categoryIsHidden && (!term || product.textContent.toLowerCase().includes(term));
    product.hidden = !matches;
    if (matches) {
      visibleCount += 1;
    }
  });

  catalogPage?.querySelector('.catalog-empty')?.remove();
  if (term && products.length && visibleCount === 0 && catalogPage) {
    const emptyState = document.createElement('div');
    emptyState.className = 'catalog-empty';
    const heading = document.createElement('h3');
    heading.textContent = 'No products match your search';
    const copy = document.createElement('p');
    copy.textContent = 'Try a different keyword like frame, acrylic, clock, name board, or gift.';
    emptyState.append(heading, copy);
    catalogPage.append(emptyState);
  }
};

if (catalogPage && APPS_SCRIPT_URL) {
  loadManagedStore()
    .then((store) => {
      if (!store) {
        return;
      }
      applyManagedFramePrices(store.framePrices || []);
      renderManagedCatalog(store.products || []);
    })
    .catch((error) => {
      console.error('Could not load the managed catalogue; the published catalogue remains available.', error);
    });
}

const productSearchTerm = (() => {
  const params = new URLSearchParams(window.location.search);
  return params.get('search') || '';
})();

const catalogProducts = document.querySelectorAll('.catalog-product-card');
if (productSearchTerm && catalogProducts.length) {
  const term = productSearchTerm.toLowerCase();
  let visibleCount = 0;

  catalogProducts.forEach((product) => {
    const text = product.textContent.toLowerCase();
    const match = text.includes(term);
    product.style.display = match ? '' : 'none';
    if (match) {
      visibleCount += 1;
    }
  });

  const catalog = document.querySelector('.catalog');
  if (catalog && visibleCount === 0) {
    const emptyState = document.createElement('div');
    emptyState.className = 'catalog-empty';
    emptyState.innerHTML = `
      <span class="empty-code">No</span>
      <div>
        <h3>No products match your search</h3>
        <p>Try a different keyword like frame, acrylic, clock, name board, or gift.</p>
      </div>
    `;
    catalog.appendChild(emptyState);
  }
}

const cartToggle = document.getElementById('cartToggle');
const cartOverlay = document.getElementById('cartOverlay');
const cartItemsNode = document.getElementById('cartItems');
const cartCountNode = document.getElementById('cartCount');
const cartTotalNode = document.getElementById('cartTotal');
const orderForm = document.getElementById('orderForm');

const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = () => reject(new Error('Could not read the selected attachment.'));
  reader.readAsDataURL(file);
});

const submitOrderToAppsScript = async (payload) => {
  await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({
      action: 'submitOrder',
      payload: JSON.stringify(payload)
    })
  });

  for (let attempt = 0; attempt < 15; attempt += 1) {
    const status = await requestAppsScript(
      { action: 'status', orderId: payload.orderId },
      6000
    );
    if (status.received) {
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 900));
  }
  throw new Error('The order was sent, but the store could not confirm that it was recorded.');
};

if (cartToggle && cartOverlay && cartItemsNode && cartCountNode && cartTotalNode && orderForm) {
  const cartStorageKey = 'thangam-order-cart';
  let cart = [];
  let pendingOrderId = '';
  let pendingOrderTimestamp = '';

  try {
    const storedCart = JSON.parse(localStorage.getItem(cartStorageKey) || '[]');
    cart = Array.isArray(storedCart) ? storedCart : [];
  } catch (error) {
    cart = [];
  }

  const formatCurrency = (amount) => new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(amount);

  const frameSizeSelect = document.getElementById('photoFrameSize');
  const frameThicknessSelect = document.getElementById('photoFrameThickness');
  const framePriceNode = document.getElementById('photoFramePrice');
  const addPhotoFrameButton = document.getElementById('addPhotoFrameToCart');
  const deliveryMethodInputs = orderForm.querySelectorAll('input[name="deliveryMethod"]');
  const deliveryDetailFields = orderForm.querySelectorAll('[data-delivery-details]');

  const updateDeliveryDetails = () => {
    const selectedMethod = orderForm.querySelector('input[name="deliveryMethod"]:checked')?.value;
    deliveryDetailFields.forEach((fieldset) => {
      const isSelected = fieldset.dataset.deliveryDetails === selectedMethod;
      fieldset.hidden = !isSelected;
      fieldset.disabled = !isSelected;
    });
  };

  deliveryMethodInputs.forEach((input) => input.addEventListener('change', updateDeliveryDetails));
  updateDeliveryDetails();

  if (frameSizeSelect && frameThicknessSelect && framePriceNode && addPhotoFrameButton) {
    const updateFrameSelection = () => {
      const selectedFrame = photoFramePriceList.find((frame) => frame.size === frameSizeSelect.value);
      frameThicknessSelect.replaceChildren(new Option(
        selectedFrame ? 'Choose a thickness' : 'Choose a size first',
        ''
      ));
      addPhotoFrameButton.disabled = true;
      framePriceNode.textContent = 'Choose a size and thickness to see the price.';

      if (!selectedFrame) {
        frameThicknessSelect.disabled = true;
        return;
      }

      Object.entries(selectedFrame.prices)
        .sort(([firstThickness], [secondThickness]) => Number(firstThickness) - Number(secondThickness))
        .forEach(([thickness, price]) => {
          frameThicknessSelect.add(new Option(
            `${thickness} in — ${formatCurrency(price)}`,
            thickness
          ));
        });
      frameThicknessSelect.disabled = false;
    };

    const updateFramePrice = () => {
      const selectedFrame = photoFramePriceList.find((frame) => frame.size === frameSizeSelect.value);
      const thickness = frameThicknessSelect.value;
      const price = selectedFrame?.prices[thickness];

      addPhotoFrameButton.disabled = !Number.isFinite(price);
      if (!Number.isFinite(price) || !selectedFrame) {
        framePriceNode.textContent = 'Choose a size and thickness to see the price.';
        return;
      }

      const thicknessId = thickness.replace('.', '-');
      addPhotoFrameButton.dataset.productId = `PF-${selectedFrame.size.toUpperCase()}-T${thicknessId}IN`;
      addPhotoFrameButton.dataset.productName = `Photo Frame (${selectedFrame.label}, ${thickness} in thickness)`;
      addPhotoFrameButton.dataset.productImage = '';
      addPhotoFrameButton.dataset.productPrice = String(price);
      framePriceNode.textContent = `Price: ${formatCurrency(price)}`;
    };

    refreshFrameSizes = () => {
      const selectedSize = frameSizeSelect.value;
      frameSizeSelect.replaceChildren(new Option('Choose a size', ''));
      photoFramePriceList.forEach((frame) => {
        frameSizeSelect.add(new Option(frame.label, frame.size));
      });
      if (photoFramePriceList.some((frame) => frame.size === selectedSize)) {
        frameSizeSelect.value = selectedSize;
      }
      updateFrameSelection();
    };

    refreshFrameSizes();
    frameSizeSelect.addEventListener('change', updateFrameSelection);
    frameThicknessSelect.addEventListener('change', updateFramePrice);
  }

  const persistCart = () => {
    localStorage.setItem(cartStorageKey, JSON.stringify(cart));
  };

  const renderCart = () => {
    cartItemsNode.replaceChildren();
    const itemCount = cart.reduce((total, item) => total + item.quantity, 0);
    cartCountNode.textContent = String(itemCount);
    cartToggle.setAttribute('aria-label', `${itemCount} items in cart. Open cart.`);

    if (!cart.length) {
      const emptyMessage = document.createElement('p');
      emptyMessage.className = 'cart-empty';
      emptyMessage.textContent = 'Your cart is empty. Add products from the collection.';
      cartItemsNode.append(emptyMessage);
    }

    cart.forEach((item) => {
      const row = document.createElement('article');
      row.className = 'cart-item';

      const details = document.createElement('div');
      const productId = document.createElement('span');
      productId.className = 'cart-item-id';
      productId.textContent = item.id;
      const name = document.createElement('h3');
      name.textContent = item.name;
      const price = document.createElement('p');
      price.textContent = item.price === null ? 'Enquire for pricing' : formatCurrency(item.price);
      details.append(productId, name, price);

      const actions = document.createElement('div');
      actions.className = 'cart-item-actions';
      const quantityLabel = Object.assign(document.createElement('span'), {
        className: 'cart-item-quantity-label',
        textContent: 'Quantity needed'
      });
      const quantityControls = document.createElement('div');
      quantityControls.className = 'cart-item-quantity-controls';
      quantityControls.append(
        createCartActionButton('decrease', item.id, 'Decrease quantity'),
        Object.assign(document.createElement('span'), { className: 'cart-item-quantity', textContent: String(item.quantity) }),
        createCartActionButton('increase', item.id, 'Increase quantity')
      );
      actions.append(quantityLabel, quantityControls, createCartActionButton('remove', item.id, 'Remove product'));

      if (item.image) {
        const image = document.createElement('img');
        image.className = 'cart-item-image';
        image.src = item.image;
        image.alt = '';
        row.append(image);
      } else {
        row.classList.add('cart-item-no-image');
      }

      row.append(details, actions);
      cartItemsNode.append(row);
    });

    const knownTotal = cart.length && cart.every((item) => Number.isFinite(item.price));
    const total = knownTotal ? cart.reduce((sum, item) => sum + item.price * item.quantity, 0) : null;
    cartTotalNode.textContent = total === null ? 'Enquire for pricing' : formatCurrency(total);
    orderForm.querySelector('.order-submit').disabled = cart.length === 0;
  };

  const createCartActionButton = (action, productId, label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.cartAction = action;
    button.dataset.productId = productId;
    button.setAttribute('aria-label', label);
    button.textContent = action === 'increase' ? '+' : action === 'decrease' ? '-' : '×';
    return button;
  };

  const openCart = () => {
    cartOverlay.hidden = false;
    cartToggle.setAttribute('aria-expanded', 'true');
    document.body.classList.add('cart-open');
    document.getElementById('orderCart').focus();
  };

  const closeCart = () => {
    cartOverlay.hidden = true;
    cartToggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('cart-open');
    cartToggle.focus();
  };

  document.querySelectorAll('.catalog-product-card').forEach((productCard) => {
    const details = productCard.querySelector('.catalog-product-details');
    const image = productCard.querySelector('.catalog-product-image');
    const serial = productCard.querySelector('.product-serial')?.textContent.trim();
    const name = details?.querySelector('h3')?.textContent.trim();
    const priceText = details?.querySelector('.product-price strong')?.textContent.trim();
    const categoryId = productCard.closest('.catalog-category')?.id;

    if (!details || !image || !serial || !name || !categoryId) {
      return;
    }

    details.append(createAddToCartButton({
      id: serial,
      name,
      image: new URL(image.getAttribute('src'), window.location.href).href,
      price: parseProductPrice(priceText)
    }));
  });

  document.addEventListener('click', (event) => {
    const addButton = event.target.closest('.add-to-cart-button');
    if (addButton) {
      const item = {
        id: addButton.dataset.productId,
        name: addButton.dataset.productName,
        image: addButton.dataset.productImage,
        price: parseProductPrice(addButton.dataset.productPrice),
        quantity: 1
      };
      const existingItem = cart.find((cartItem) => cartItem.id === item.id);
      if (existingItem) {
        existingItem.quantity += 1;
      } else {
        cart.push(item);
      }
      persistCart();
      renderCart();
      const originalLabel = addButton.textContent;
      addButton.textContent = 'Added';
      window.setTimeout(() => {
        addButton.textContent = originalLabel;
      }, 1200);
      return;
    }

    const cartAction = event.target.closest('[data-cart-action]');
    if (!cartAction) {
      return;
    }

    const cartItem = cart.find((item) => item.id === cartAction.dataset.productId);
    if (!cartItem) {
      return;
    }

    if (cartAction.dataset.cartAction === 'increase') {
      cartItem.quantity += 1;
    } else if (cartAction.dataset.cartAction === 'decrease') {
      cartItem.quantity -= 1;
      if (cartItem.quantity <= 0) {
        cart = cart.filter((item) => item.id !== cartItem.id);
      }
    } else {
      cart = cart.filter((item) => item.id !== cartItem.id);
    }

    persistCart();
    renderCart();
  });

  cartToggle.addEventListener('click', openCart);
  cartOverlay.querySelectorAll('[data-close-cart]').forEach((button) => button.addEventListener('click', closeCart));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !cartOverlay.hidden) {
      closeCart();
    }
  });

  orderForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!cart.length || !orderForm.reportValidity()) {
      return;
    }

    const formData = new FormData(orderForm);
    const orderDate = new Date();
    const orderDateParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(orderDate).map(({ type, value }) => [type, value]));
    const dateStamp = `${orderDateParts.year}${orderDateParts.month}${orderDateParts.day}`;
    const timeStamp = `${orderDateParts.hour}${orderDateParts.minute}${orderDateParts.second}`;
    const orderTimestamp = pendingOrderTimestamp ||
      `${orderDateParts.day}/${orderDateParts.month}/${orderDateParts.year} ${orderDateParts.hour}:${orderDateParts.minute}:${orderDateParts.second} IST`;
    const randomValue = window.crypto?.randomUUID?.() ||
      Math.random().toString(36).slice(2, 14).padEnd(12, '0');
    const randomStamp = randomValue.replace(/-/g, '').slice(0, 12).toUpperCase();
    const orderId = pendingOrderId || `THG-${dateStamp}-${timeStamp}-${randomStamp}`;
    const knownTotal = cart.every((item) => Number.isFinite(item.price));
    const total = knownTotal ? cart.reduce((sum, item) => sum + item.price * item.quantity, 0) : null;
    const deliveryMethod = formData.get('deliveryMethod');
    const deliveryDetails = [];

    if (deliveryMethod === 'Bus') {
      deliveryDetails.push(`Bus delivery place: ${formData.get('busPlace')}`);
    } else if (deliveryMethod === 'Courier') {
      const courierAddress = [
        ['Door no. / house no.', formData.get('addressDoor')],
        ['Building name / street name', formData.get('addressStreet')],
        ['Landmark', formData.get('addressLandmark')],
        ['Area or locality', formData.get('addressLocality')],
        ['City', formData.get('addressCity')],
        ['Pin code', formData.get('addressPinCode')]
      ]
        .filter(([, value]) => value)
        .map(([label, value]) => `${label}: ${value}`);
      deliveryDetails.push(`Courier address:\n${courierAddress.join('\n')}`);
    }

    const itemLines = cart.map((item, index) => {
      const rate = item.price === null ? 'Enquire for pricing' : formatCurrency(item.price);
      const amount = item.price === null ? 'Enquire for pricing' : formatCurrency(item.price * item.quantity);
      const itemLine = `${index + 1}. Product ID: ${item.id} - ${item.name} | Quantity needed: ${item.quantity} | Rate: ${rate} | Amount: ${amount}`;
      return item.image ? `${itemLine}\nImage: ${item.image}` : itemLine;
    });
    const message = [
      `THANGAM PHOTO FRAMES & GIFTS - ORDER REQUEST`,
      `Order ID: ${orderId}`,
      `Order placed: ${orderTimestamp}`,
      `Customer name: ${formData.get('customerName')}`,
      `Mobile: ${formData.get('customerMobile')}`,
      `Delivery method: ${deliveryMethod}`,
      ...deliveryDetails,
      '',
      'PRODUCTS',
      ...itemLines,
      '',
      `Total: ${total === null ? 'Enquire for pricing' : formatCurrency(total)}`
    ].join('\n');
    const whatsappUrl = `https://wa.me/919789707615?text=${encodeURIComponent(message)}`;
    const attachmentInput = orderForm.querySelector('input[name="attachment"]');
    const attachmentFile = attachmentInput?.files?.[0];
    const submitButton = orderForm.querySelector('.order-submit');
    const feedback = orderForm.querySelector('.order-feedback');
    const websiteField = formData.get('website');

    const saveAndContinue = async () => {
      if (!APPS_SCRIPT_URL) {
        if (attachmentFile) {
          if (feedback) {
            feedback.textContent = 'File upload is unavailable until the Google Apps Script backend is configured.';
            feedback.dataset.state = 'error';
          }
          return;
        }
        window.location.assign(whatsappUrl);
        return;
      }

      if (attachmentFile && attachmentFile.size > 5 * 1024 * 1024) {
        if (feedback) {
          feedback.textContent = 'The attachment must be 5 MB or smaller.';
          feedback.dataset.state = 'error';
        }
        return;
      }

      if (attachmentFile && !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(attachmentFile.type)) {
        if (feedback) {
          feedback.textContent = 'Attach a JPG, PNG, WebP image, or PDF file.';
          feedback.dataset.state = 'error';
        }
        return;
      }

      const deliveryDetails = deliveryMethod === 'Bus'
        ? `Bus delivery place: ${formData.get('busPlace')}`
        : deliveryMethod === 'Courier'
          ? [
            ['Door no. / house no.', formData.get('addressDoor')],
            ['Building name / street name', formData.get('addressStreet')],
            ['Landmark', formData.get('addressLandmark')],
            ['Area or locality', formData.get('addressLocality')],
            ['City', formData.get('addressCity')],
            ['Pin code', formData.get('addressPinCode')]
          ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n')
          : '';

      const payload = {
        orderId,
        customerName: formData.get('customerName'),
        customerMobile: formData.get('customerMobile'),
        deliveryMethod,
        deliveryDetails,
        website: websiteField,
        items: cart.map(({ id, name, price, quantity }) => ({ id, name, price, quantity }))
      };

      try {
        pendingOrderId = orderId;
        pendingOrderTimestamp = orderTimestamp;
        if (attachmentFile) {
          payload.attachment = {
            fileName: attachmentFile.name.replace(/[^\w.-]+/g, '_').slice(0, 120),
            mimeType: attachmentFile.type,
            data: await readFileAsBase64(attachmentFile)
          };
        }
        if (feedback) {
          feedback.textContent = 'Saving your order securely...';
          feedback.dataset.state = 'pending';
        }
        submitButton.disabled = true;
        await submitOrderToAppsScript(payload);
        if (feedback) {
          feedback.textContent = 'Order recorded. Continuing to WhatsApp...';
          feedback.dataset.state = 'success';
        }
        window.location.assign(whatsappUrl);
      } catch (error) {
        console.error('Could not confirm order submission.', error);
        if (feedback) {
          feedback.textContent = `${error.message} Your cart is unchanged; please retry or contact the shop before placing another order.`;
          feedback.dataset.state = 'error';
        }
        submitButton.disabled = false;
      }
    };

    saveAndContinue();
  });

  renderCart();
}
