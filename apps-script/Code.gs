const PRODUCT_COLUMNS = [
  'productId',
  'categoryId',
  'categoryName',
  'name',
  'description',
  'imageUrl',
  'price',
  'featured',
  'active',
  'sortOrder'
];

const ORDER_COLUMNS = [
  'orderId',
  'createdAt',
  'customerName',
  'customerMobile',
  'deliveryMethod',
  'deliveryDetails',
  'itemsJson',
  'estimatedTotal',
  'status',
  'attachmentName',
  'attachmentFileId'
];

const FRAME_PRICE_COLUMNS = ['size', 'label', 'thickness', 'price', 'active'];
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

function setupStore() {
  const properties = PropertiesService.getScriptProperties();
  let spreadsheetId = properties.getProperty('STORE_SPREADSHEET_ID');
  let spreadsheet;
  let createdSpreadsheet = false;

  if (spreadsheetId) {
    spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  } else {
    spreadsheet = SpreadsheetApp.create('Thangam Store Data');
    spreadsheetId = spreadsheet.getId();
    properties.setProperty('STORE_SPREADSHEET_ID', spreadsheetId);
    createdSpreadsheet = true;
  }

  const productSheet = ensureSheet_(spreadsheet, 'Products', PRODUCT_COLUMNS);
  seedProducts_(productSheet);
  ensureSheet_(spreadsheet, 'Orders', ORDER_COLUMNS);
  const frameSheet = ensureSheet_(spreadsheet, 'FramePrices', FRAME_PRICE_COLUMNS);
  seedFramePrices_(frameSheet);
  if (createdSpreadsheet) {
    const defaultSheet = spreadsheet.getSheetByName('Sheet1');
    if (defaultSheet) {
      spreadsheet.deleteSheet(defaultSheet);
    }
  }

  if (!properties.getProperty('ORDER_UPLOAD_FOLDER_ID')) {
    const folder = DriveApp.createFolder('Thangam Order Attachments');
    properties.setProperty('ORDER_UPLOAD_FOLDER_ID', folder.getId());
  }

  Logger.log('Store spreadsheet: ' + spreadsheet.getUrl());
  Logger.log('Order attachments folder: https://drive.google.com/drive/folders/' +
    properties.getProperty('ORDER_UPLOAD_FOLDER_ID'));
}

function doGet(event) {
  const params = event && event.parameter ? event.parameter : {};
  const callback = params.callback || '';
  let response;

  if (params.action === 'catalogue') {
    response = {
      ok: true,
      products: readProducts_(),
      framePrices: readFramePrices_()
    };
  } else if (params.action === 'status') {
    response = { ok: true, received: orderExists_(params.orderId || '') };
  } else {
    response = { ok: false, error: 'Unsupported action.' };
  }

  return jsonp_(response, callback);
}

function doPost(event) {
  if (!event || !event.parameter || event.parameter.action !== 'submitOrder') {
    throw new Error('Unsupported action.');
  }

  const payload = JSON.parse(event.parameter.payload || '{}');
  validateOrder_(payload);
  payload.items = canonicalizeItems_(payload.items);
  saveOrder_(payload);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, received: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonp_(value, callback) {
  const json = JSON.stringify(value);
  if (!callback) {
    return ContentService.createTextOutput(json)
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    throw new Error('Invalid callback.');
  }

  return ContentService.createTextOutput(callback + '(' + json + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function ensureSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else {
    const currentHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    if (headers.some((header, index) => currentHeaders[index] !== header)) {
      throw new Error('Unexpected columns in the ' + name + ' sheet.');
    }
  }

  return sheet;
}

function seedFramePrices_(sheet) {
  if (sheet.getLastRow() > 1) {
    return;
  }

  const sizes = [
    ['6x4', '6 × 4 in', { '1': 200 }],
    ['8x6', '8 × 6 in', { '1': 350 }],
    ['10x8', '10 × 8 in', { '1': 450 }],
    ['12x8', '12 × 8 in', { '1': 550, '1.5': 650 }],
    ['12x10', '12 × 10 in', { '1': 650, '1.5': 750 }],
    ['10x15', '10 × 15 in', { '1': 750, '1.5': 850 }],
    ['12x15', '12 × 15 in', { '1': 850, '1.5': 950 }],
    ['12x18', '12 × 18 in', { '1': 1100, '1.5': 1300, '2': 1500 }],
    ['16x20', '16 × 20 in', { '1': 1400, '1.5': 1600, '2': 1800 }],
    ['16x24', '16 × 24 in', { '1': 1800, '1.5': 2000, '2': 2200 }],
    ['20x24', '20 × 24 in', { '1': 2200, '1.5': 2400, '2': 2700 }],
    ['20x30', '20 × 30 in', { '1': 2700, '1.5': 3000, '2': 3400 }],
    ['24x30', '24 × 30 in', { '1': 3000, '1.5': 3300, '2': 3600 }],
    ['24x36', '24 × 36 in', { '1': 3300, '1.5': 3600, '2': 3900 }],
    ['24x48', '24 × 48 in', { '1': 4000, '1.5': 4600, '2': 5500 }]
  ];
  const rows = [];

  sizes.forEach(function (size) {
    Object.keys(size[2]).forEach(function (thickness) {
      rows.push([size[0], size[1], Number(thickness), size[2][thickness], true]);
    });
  });

  sheet.getRange(2, 1, rows.length, FRAME_PRICE_COLUMNS.length).setValues(rows);
}

function readProducts_() {
  const sheet = storeSpreadsheet_().getSheetByName('Products');
  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  return sheet.getRange(2, 1, sheet.getLastRow() - 1, PRODUCT_COLUMNS.length)
    .getValues()
    .filter(function (row) {
      return row[0] &&
        /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(row[0])) &&
        /^[a-z0-9][a-z0-9-]{0,59}$/.test(String(row[1])) &&
        String(row[2]).trim() &&
        String(row[3]).trim() &&
        String(row[3]).length <= 160 &&
        row[8] !== false &&
        String(row[8]).toLowerCase() !== 'false';
    })
    .map(function (row) {
      const price = row[6] === '' || row[6] === null ? null : Number(row[6]);
      return {
        id: String(row[0]),
        categoryId: String(row[1]),
        categoryName: String(row[2]),
        name: String(row[3]),
        description: String(row[4]),
        image: String(row[5]),
        price: price !== null && Number.isFinite(price) && price >= 0 ? price : null,
        featured: row[7] === true || String(row[7]).toLowerCase() === 'true',
        sortOrder: Number(row[9]) || 0
      };
    })
    .sort(function (first, second) {
      return first.sortOrder - second.sortOrder || first.name.localeCompare(second.name);
    });
}

function readFramePrices_() {
  const sheet = storeSpreadsheet_().getSheetByName('FramePrices');
  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  return sheet.getRange(2, 1, sheet.getLastRow() - 1, FRAME_PRICE_COLUMNS.length)
    .getValues()
    .filter(function (row) {
      return row[0] && row[2] !== '' && row[3] !== '' &&
        Number.isFinite(Number(row[3])) && Number(row[3]) >= 0 &&
        row[4] !== false && String(row[4]).toLowerCase() !== 'false';
    })
    .map(function (row) {
      return {
        size: String(row[0]),
        label: String(row[1]),
        thickness: String(row[2]),
        price: Number(row[3])
      };
    });
}

function storeSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('STORE_SPREADSHEET_ID');
  if (!spreadsheetId) {
    throw new Error('Run setupStore before using the store API.');
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

function validateOrder_(order) {
  if (!order || !/^THG-[0-9]{8}-[A-Z0-9]{12}$/.test(String(order.orderId || ''))) {
    throw new Error('Invalid order ID.');
  }
  if (String(order.customerName || '').trim().length < 2 ||
      String(order.customerName).length > 120) {
    throw new Error('Enter a valid customer name.');
  }
  if (!/^[+\d()\s-]{8,20}$/.test(String(order.customerMobile || ''))) {
    throw new Error('Enter a valid mobile number.');
  }
  if (!['Bus', 'Courier', 'Shop pickup'].includes(order.deliveryMethod)) {
    throw new Error('Invalid delivery method.');
  }
  if (String(order.website || '').trim()) {
    throw new Error('Invalid order request.');
  }
  if (!Array.isArray(order.items) || order.items.length < 1 || order.items.length > 30) {
    throw new Error('The order must contain between 1 and 30 items.');
  }

  order.items.forEach(function (item) {
    if (!item || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(item.id || '')) ||
        String(item.name || '').trim().length < 1 ||
        String(item.name).length > 160 ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1 || Number(item.quantity) > 50 ||
        (item.price !== null && (!Number.isFinite(Number(item.price)) || Number(item.price) < 0))) {
      throw new Error('The order contains an invalid product.');
    }
  });

  if (order.attachment) {
    const attachment = order.attachment;
    if (!ALLOWED_ATTACHMENT_TYPES.includes(attachment.mimeType) ||
        !/^[A-Za-z0-9._ -]{1,120}$/.test(String(attachment.fileName || '')) ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(String(attachment.data || ''))) {
      throw new Error('The attachment is invalid.');
    }
    if (String(attachment.data).length > Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 8) {
      throw new Error('The attachment is too large.');
    }
  }
}

function canonicalizeItems_(items) {
  const productsById = {};
  readProducts_().forEach(function (product) {
    productsById[product.id] = product;
  });
  const framePrices = readFramePrices_();

  return items.map(function (item) {
    const quantity = Number(item.quantity);
    const product = productsById[item.id];
    if (product) {
      return {
        id: product.id,
        name: product.name,
        price: product.price,
        quantity: quantity
      };
    }

    const frameMatch = /^PF-([0-9]+X[0-9]+)-T([0-9]+(?:-[0-9]+)?)IN$/.exec(item.id);
    if (frameMatch) {
      const size = frameMatch[1].toLowerCase();
      const thickness = frameMatch[2].replace('-', '.');
      const framePrice = framePrices.find(function (frame) {
        return frame.size.toLowerCase() === size &&
          String(Number(frame.thickness)) === String(Number(thickness));
      });
      if (framePrice) {
        return {
          id: item.id,
          name: 'Photo Frame (' + framePrice.label + ', ' + thickness + ' in thickness)',
          price: framePrice.price,
          quantity: quantity
        };
      }
    }

    throw new Error('The order contains a product that is not in the active catalogue.');
  });
}

function saveOrder_(order) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const spreadsheet = storeSpreadsheet_();
    const sheet = spreadsheet.getSheetByName('Orders');
    if (!sheet) {
      throw new Error('The Orders sheet is missing. Run setupStore again.');
    }

    if (findOrderRow_(sheet, order.orderId)) {
      return;
    }

    let attachmentFile = null;
    if (order.attachment) {
      const bytes = Utilities.base64Decode(order.attachment.data);
      if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) {
        throw new Error('The attachment must be 5 MB or smaller.');
      }

      const folderId = PropertiesService.getScriptProperties().getProperty('ORDER_UPLOAD_FOLDER_ID');
      if (!folderId) {
        throw new Error('The order attachment folder is not configured.');
      }
      const safeName = String(order.attachment.fileName).replace(/[^\w.-]+/g, '_');
      const blob = Utilities.newBlob(bytes, order.attachment.mimeType, safeName);
      attachmentFile = DriveApp.getFolderById(folderId).createFile(blob);
    }

    const total = order.items.every(function (item) {
      return item.price !== null && Number.isFinite(Number(item.price));
    })
      ? order.items.reduce(function (sum, item) {
        return sum + Number(item.price) * Number(item.quantity);
      }, 0)
      : '';
    const deliveryDetails = String(order.deliveryDetails || '').slice(0, 1000);
    const row = [
      order.orderId,
      new Date(),
      safeCell_(order.customerName.trim()),
      safeCell_(order.customerMobile.trim()),
      order.deliveryMethod,
      safeCell_(deliveryDetails),
      safeCell_(JSON.stringify(order.items)),
      total,
      'New',
      attachmentFile ? safeCell_(attachmentFile.getName()) : '',
      attachmentFile ? attachmentFile.getId() : ''
    ];

    try {
      sheet.getRange(sheet.getLastRow() + 1, 1, 1, ORDER_COLUMNS.length).setValues([row]);
    } catch (error) {
      if (attachmentFile) {
        attachmentFile.setTrashed(true);
      }
      throw error;
    }
  } finally {
    lock.releaseLock();
  }
}

function orderExists_(orderId) {
  if (!/^THG-[0-9]{8}-[A-Z0-9]{12}$/.test(String(orderId || ''))) {
    return false;
  }

  const sheet = storeSpreadsheet_().getSheetByName('Orders');
  return Boolean(sheet && findOrderRow_(sheet, orderId));
}

function findOrderRow_(sheet, orderId) {
  if (sheet.getLastRow() < 2) {
    return null;
  }
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 1)
    .createTextFinder(orderId)
    .matchEntireCell(true)
    .findNext();
}

function safeCell_(value) {
  const text = String(value);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}
