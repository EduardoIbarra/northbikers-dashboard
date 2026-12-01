import { useState, useEffect, useMemo } from 'react';
import Head from 'next/head';
import { getSupabase } from '../utils/supabase';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const centsToMoney = (c) => MXN.format((c ?? 0) / 100);

export default function ProductsPage() {
  const supabase = getSupabase();

  const [products, setProducts] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [routeProducts, setRouteProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [showFormModal, setShowFormModal] = useState(false);
  const [showSalesModal, setShowSalesModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [inspectingProduct, setInspectingProduct] = useState(null);

  // Sales state
  const [sales, setSales] = useState([]);
  const [loadingSales, setLoadingSales] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    price: '',
    custom_fields_schema: '',
    shipping_enabled: false,
    shipping_price: '200',
    shipping_details: '',
    pickup_details: '',
    is_active: true,
    selectedRoutes: [],
  });
  // Images state (unified for existing and new uploads to allow re-ordering)
  const [productImages, setProductImages] = useState([]);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [saving, setSaving] = useState(false);

  // Custom Fields Schema helper functions for visual builder
  const getCustomFieldsList = () => {
    if (!formData.custom_fields_schema) return [];
    try {
      const parsed = typeof formData.custom_fields_schema === 'string'
        ? JSON.parse(formData.custom_fields_schema)
        : formData.custom_fields_schema;
      if (parsed && Array.isArray(parsed.fields)) {
        return parsed.fields;
      }
    } catch (e) {
      // ignore
    }
    return [];
  };

  const getVariantsList = () => {
    if (!formData.custom_fields_schema) return [];
    try {
      const parsed = typeof formData.custom_fields_schema === 'string'
        ? JSON.parse(formData.custom_fields_schema)
        : formData.custom_fields_schema;
      if (parsed && Array.isArray(parsed.variants)) {
        return parsed.variants;
      }
    } catch (e) {}
    return [];
  };

  const syncVariantsToFields = (variants, currentFields) => {
    const activeSizes = variants.map(v => v.size).filter(Boolean);
    let tallaFieldIndex = currentFields.findIndex(f => f.name === 'talla' || (f.label && f.label.toLowerCase().includes('talla')));
    
    if (activeSizes.length > 0) {
      if (tallaFieldIndex >= 0) {
        currentFields[tallaFieldIndex] = {
          ...currentFields[tallaFieldIndex],
          options: activeSizes,
        };
      } else {
        currentFields.push({
          name: 'talla',
          label: 'Talla',
          type: 'select',
          required: true,
          options: activeSizes,
        });
      }
    }
    return currentFields;
  };

  const handleAddField = () => {
    const fields = getCustomFieldsList();
    const variants = getVariantsList();
    const newField = {
      name: `campo_${fields.length + 1}`,
      label: `Campo ${fields.length + 1}`,
      type: 'text',
      required: false,
      options: []
    };
    const updated = [...fields, newField];
    setFormData(prev => ({
      ...prev,
      custom_fields_schema: JSON.stringify({ fields: updated, variants }, null, 2)
    }));
  };

  const handleUpdateField = (index, key, val) => {
    const fields = getCustomFieldsList();
    const variants = getVariantsList();
    const updatedFields = fields.map((field, idx) => {
      if (idx === index) {
        if (key === 'label') {
          const nameVal = val.toLowerCase()
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]/g, '_')
            .replace(/__+/g, '_')
            .replace(/^_+|_+$/g, '');
          return { ...field, label: val, name: nameVal };
        }
        if (key === 'options_raw') {
          return { ...field, options: val };
        }
        return { ...field, [key]: val };
      }
      return field;
    });
    setFormData(prev => ({
      ...prev,
      custom_fields_schema: JSON.stringify({ fields: updatedFields, variants }, null, 2)
    }));
  };

  const handleDeleteField = (index) => {
    const fields = getCustomFieldsList();
    const variants = getVariantsList();
    const updatedFields = fields.filter((_, idx) => idx !== index);
    setFormData(prev => ({
      ...prev,
      custom_fields_schema: (updatedFields.length > 0 || variants.length > 0)
        ? JSON.stringify({ fields: updatedFields, variants }, null, 2)
        : ''
    }));
  };

  const handleAddVariant = (sizeName = '', stockCount = 0) => {
    const variants = getVariantsList();
    const fields = getCustomFieldsList();
    const newVariant = { size: sizeName || `Talla ${variants.length + 1}`, stock: Number(stockCount) || 0 };
    const updatedVariants = [...variants, newVariant];
    const updatedFields = syncVariantsToFields(updatedVariants, [...fields]);

    setFormData(prev => ({
      ...prev,
      custom_fields_schema: JSON.stringify({ fields: updatedFields, variants: updatedVariants }, null, 2)
    }));
  };

  const handleAddStandardSizes = () => {
    const standardSizes = [
      { size: 'CH', stock: 10 },
      { size: 'M', stock: 10 },
      { size: 'G', stock: 10 },
      { size: 'XG', stock: 10 },
      { size: 'XXG', stock: 5 },
    ];
    const fields = getCustomFieldsList();
    const updatedFields = syncVariantsToFields(standardSizes, [...fields]);

    setFormData(prev => ({
      ...prev,
      custom_fields_schema: JSON.stringify({ fields: updatedFields, variants: standardSizes }, null, 2)
    }));
  };

  const handleUpdateVariant = (index, key, val) => {
    const variants = getVariantsList();
    const fields = getCustomFieldsList();
    const updatedVariants = variants.map((v, idx) => {
      if (idx === index) {
        return { ...v, [key]: key === 'stock' ? Math.max(0, parseInt(val) || 0) : val };
      }
      return v;
    });

    const updatedFields = syncVariantsToFields(updatedVariants, [...fields]);

    setFormData(prev => ({
      ...prev,
      custom_fields_schema: JSON.stringify({ fields: updatedFields, variants: updatedVariants }, null, 2)
    }));
  };

  const handleDeleteVariant = (index) => {
    const variants = getVariantsList();
    const fields = getCustomFieldsList();
    const updatedVariants = variants.filter((_, idx) => idx !== index);
    const updatedFields = syncVariantsToFields(updatedVariants, [...fields]);

    setFormData(prev => ({
      ...prev,
      custom_fields_schema: (updatedFields.length > 0 || updatedVariants.length > 0)
        ? JSON.stringify({ fields: updatedFields, variants: updatedVariants }, null, 2)
        : ''
    }));
  };

  const [copiedId, setCopiedId] = useState(null);

  const handleCopyLink = (productId) => {
    const link = `https://www.northbikers.com/product/${productId}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedId(productId);
      toast.success('¡Enlace de producto copiado!');
      setTimeout(() => setCopiedId(null), 2000);
    }).catch(err => {
      console.error('Failed to copy', err);
      toast.error('No se pudo copiar el enlace.');
    });
  };

  const BUNDLES_DEFINITIONS = [
    {
      id: 'motorrax-coleccion-naranja-2026',
      title: 'MOTORRAX Colección Naranja 2026',
      subtitle: 'COLECCIÓN OFICIAL EXCLUSIVA (10% OFF)',
      description: 'Equípate con la colección naranja 2026 completa: Jersey MOTORRAX (+Buff), Gorra Oficial, Rompevientos y Termo Botella Acero Inoxidable 32 Oz.',
      discountPercentage: 10,
      productIds: [
        'db18cf9c-f5c7-42e5-b4b1-ea37fc6eb6c0', // Jersey MOTORRAX
        '4aa21594-88f9-4364-a592-45ebc8afc521', // Gorra Oficial
        '39a8d102-aa52-4ff9-a75f-7ebc211ea5a3', // Rompevientos
        '2494d3f8-48e7-4890-ad1c-02d4025ec280', // Termo Botella
      ],
    },
  ];

  const [inspectingBundle, setInspectingBundle] = useState(null);
  const [showBundleModal, setShowBundleModal] = useState(false);
  const [bundleSalesData, setBundleSalesData] = useState([]);
  const [loadingBundleSales, setLoadingBundleSales] = useState(false);

  const [salesCounts, setSalesCounts] = useState({});
  const [epSalesRaw, setEpSalesRaw] = useState([]);

  // Fetch initial data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [
        { data: prodData, error: prodErr },
        { data: routeData, error: routeErr },
        { data: rpData, error: rpErr },
        { data: epProdData, error: epProdErr },
        { data: profProdData, error: profProdErr },
      ] = await Promise.all([
        supabase.from('products').select('*').order('created_at', { ascending: false }),
        supabase.from('routes').select('id, title').order('id', { ascending: false }),
        supabase.from('route_products').select('*'),
        supabase.from('event_profile_product').select(`
          id, product_id, quantity, unit_price_cents, notes, created_at,
          event_profile (
            id, full_name, payment_status, participant_number, name_on_jersey,
            profile:profiles ( id, name, email )
          )
        `),
        supabase.from('profile_product').select('product_id, quantity'),
      ]);

      if (prodErr) throw prodErr;
      if (routeErr) throw routeErr;
      if (rpErr) throw rpErr;

      setEpSalesRaw(epProdData || []);

      // Compute total units sold per product
      const counts = {};
      (epProdData || []).forEach(item => {
        let notesObj = {};
        if (typeof item.notes === 'string') {
          try { notesObj = JSON.parse(item.notes); } catch (e) {}
        } else if (typeof item.notes === 'object' && item.notes !== null) {
          notesObj = item.notes;
        }

        const isEpPaid = item.event_profile?.payment_status === 'paid';
        const isNotesPaid = notesObj.payment_status === 'paid';

        if (isEpPaid || isNotesPaid) {
          counts[item.product_id] = (counts[item.product_id] || 0) + (item.quantity || 1);
        }
      });

      (profProdData || []).forEach(item => {
        counts[item.product_id] = (counts[item.product_id] || 0) + (item.quantity || 1);
      });

      setProducts(prodData || []);
      setRoutes(routeData || []);
      setRouteProducts(rpData || []);
      setSalesCounts(counts);
    } catch (err) {
      console.error(err);
      toast.error('Error cargando los datos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Fetch sales for inspecting product
  const fetchSales = async (product) => {
    if (!product) return;
    try {
      setLoadingSales(true);
      setSales([]);

      // 1. Fetch sales from event_profile_product (registration add-ons & bundle purchases)
      const { data: epProdData, error: epProdErr } = await supabase
        .from('event_profile_product')
        .select(`
          id, quantity, unit_price_cents, notes, created_at,
          event_profile (
            id, full_name, payment_status, participant_number, name_on_jersey,
            profile:profiles ( id, name, email )
          )
        `)
        .eq('product_id', product.id);

      if (epProdErr) throw epProdErr;

      // 2. Fetch sales from profile_product (direct/standalone purchases)
      const { data: profProdData, error: profProdErr } = await supabase
        .from('profile_product')
        .select(`
          id, quantity, unit_price_cents, notes, created_at,
          profile:profiles ( id, name, email )
        `)
        .eq('product_id', product.id);

      if (profProdErr) throw profProdErr;

      // Filter and map registrations & bundle sales
      const salesFromEp = (epProdData || [])
        .filter(item => {
          let notesObj = {};
          if (typeof item.notes === 'string') {
            try { notesObj = JSON.parse(item.notes); } catch (e) {}
          } else if (typeof item.notes === 'object' && item.notes !== null) {
            notesObj = item.notes;
          }
          const isEpPaid = item.event_profile?.payment_status === 'paid';
          const isNotesPaid = notesObj.payment_status === 'paid';
          return isEpPaid || isNotesPaid;
        })
        .map(item => {
          let delivery_method = 'pickup';
          let shipping_address = '';
          let customFieldsAnswers = {};

          if (item.notes) {
            try {
              const parsed = typeof item.notes === 'string' ? JSON.parse(item.notes) : item.notes;
              delivery_method = parsed.delivery_method || 'pickup';
              shipping_address = parsed.shipping_address || '';
              
              // Delete delivery & payment status info to clean custom field answers
              const cleanObj = { ...parsed };
              delete cleanObj.delivery_method;
              delete cleanObj.shipping_address;
              delete cleanObj.payment_status;
              customFieldsAnswers = cleanObj;
            } catch (e) {
              console.error('Failed to parse notes', e);
            }
          }

          const isBundle = !!customFieldsAnswers.is_bundle || !!customFieldsAnswers.bundle_id;

          return {
            id: item.id,
            created_at: item.created_at,
            quantity: item.quantity,
            unit_price_cents: item.unit_price_cents,
            total_cents: item.quantity * item.unit_price_cents,
            buyer_name: customFieldsAnswers.nombre || item.event_profile?.full_name || item.event_profile?.profile?.name || 'Participante',
            buyer_email: item.event_profile?.profile?.email || '—',
            participant_number: item.event_profile?.participant_number ?? null,
            name_on_jersey: item.event_profile?.name_on_jersey || '',
            delivery_method,
            shipping_address,
            answers: customFieldsAnswers,
            type: isBundle ? 'Paquete / Bundle' : 'Registro / Add-on',
          };
        });

      // Map direct purchases
      const salesFromDirect = (profProdData || []).map(item => {
        let delivery_method = 'pickup';
        let shipping_address = '';
        let customFieldsAnswers = {};

        if (item.notes) {
          try {
            const parsed = typeof item.notes === 'string' ? JSON.parse(item.notes) : item.notes;
            delivery_method = parsed.delivery_method || 'pickup';
            shipping_address = parsed.shipping_address || '';
            
            const cleanObj = { ...parsed };
            delete cleanObj.delivery_method;
            delete cleanObj.shipping_address;
            customFieldsAnswers = cleanObj;
          } catch (e) {
            console.error('Failed to parse notes', e);
          }
        }

        return {
          id: item.id,
          created_at: item.created_at,
          quantity: item.quantity,
          unit_price_cents: item.unit_price_cents,
          total_cents: item.quantity * item.unit_price_cents,
          buyer_name: item.profile?.name || 'Cliente',
          buyer_email: item.profile?.email || '—',
          participant_number: null,
          name_on_jersey: '',
          delivery_method,
          shipping_address,
          answers: customFieldsAnswers,
          type: 'Compra Directa',
        };
      });

      // Combine and sort
      const combined = [...salesFromEp, ...salesFromDirect].sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );

      setSales(combined);
    } catch (err) {
      console.error(err);
      toast.error('Error cargando las ventas de este producto.');
    } finally {
      setLoadingSales(false);
    }
  };

  // Trigger sales fetch when inspecting product changes
  useEffect(() => {
    if (inspectingProduct) {
      fetchSales(inspectingProduct);
    }
  }, [inspectingProduct]);

  // Aggregate quantity sold per product ID
  const salesCountMap = useMemo(() => {
    // Note: To show counts on the main list immediately without clicking, we can't wait for individual sales fetch.
    // Instead, let's write a quick lightweight query for total units sold per product, or aggregate locally when listing.
    // But since the product list is displayed, we want to know units sold. Let's do a lightweight select of all event_profile_product and profile_product rows.
    // Let's load the total quantities dynamically in fetchData!
    // But to keep it simple, we can load all records and sum them in useEffect.
    return {};
  }, [products]);

  // Handle soft delete / toggling active status
  const handleToggleActive = async (product) => {
    try {
      const nextStatus = product.is_active === false;
      const { error } = await supabase
        .from('products')
        .update({ is_active: nextStatus })
        .eq('id', product.id);

      if (error) throw error;

      toast.success(nextStatus ? 'Producto activado.' : 'Producto desactivado (Soft delete).');
      
      // Update local state
      setProducts(prev =>
        prev.map(p => p.id === product.id ? { ...p, is_active: nextStatus } : p)
      );
    } catch (err) {
      console.error(err);
      toast.error('No se pudo cambiar el estado del producto.');
    }
  };

  // Open creation modal
  const handleOpenCreate = () => {
    setEditingProduct(null);
    setFormData({
      title: '',
      description: '',
      price: '',
      custom_fields_schema: '',
      shipping_enabled: false,
      shipping_price: '200',
      shipping_details: '',
      pickup_details: '',
      is_active: true,
      selectedRoutes: [],
    });
    setProductImages([]);
    setShowFormModal(true);
  };

  // Open edit modal
  const handleOpenEdit = (product) => {
    setEditingProduct(product);
    
    // Find associated route IDs
    const linkedRouteIds = routeProducts
      .filter(rp => rp.product_id === product.id)
      .map(rp => rp.route_id);

    setFormData({
      title: product.title || '',
      description: product.description || '',
      price: product.price_cents ? (product.price_cents / 100).toString() : '',
      custom_fields_schema: product.custom_fields_schema ? JSON.stringify(product.custom_fields_schema, null, 2) : '',
      shipping_enabled: !!product.shipping_enabled,
      shipping_price: product.shipping_price_cents ? (product.shipping_price_cents / 100).toString() : '200',
      shipping_details: product.shipping_details || '',
      pickup_details: product.pickup_details || '',
      is_active: product.is_active !== false,
      selectedRoutes: linkedRouteIds,
    });

    const pics = (product.pictures_csv || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    setProductImages(pics.map((src, i) => ({
      id: `existing-${i}-${src}`,
      type: 'existing',
      url: src,
    })));
    setShowFormModal(true);
  };

  // Handle form changes
  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleRouteToggle = (routeId) => {
    setFormData(prev => {
      const current = prev.selectedRoutes;
      const next = current.includes(routeId)
        ? current.filter(id => id !== routeId)
        : [...current, routeId];
      return { ...prev, selectedRoutes: next };
    });
  };

  // Image handling and reordering
  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFiles = Array.from(e.target.files);
      const newItems = selectedFiles.map((file, i) => ({
        id: `new-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
        type: 'new',
        url: URL.createObjectURL(file),
        file,
      }));
      setProductImages(prev => [...prev, ...newItems]);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (index) => {
    setProductImages(prev => {
      const item = prev[index];
      if (item && item.type === 'new' && item.url) {
        URL.revokeObjectURL(item.url);
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleMoveImage = (index, direction) => {
    setProductImages(prev => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const updated = [...prev];
      const temp = updated[index];
      updated[index] = updated[targetIndex];
      updated[targetIndex] = temp;
      return updated;
    });
  };

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === targetIndex) return;
    setProductImages(prev => {
      const updated = [...prev];
      const [draggedItem] = updated.splice(draggedIndex, 1);
      updated.splice(targetIndex, 0, draggedItem);
      return updated;
    });
    setDraggedIndex(null);
  };

  // Submit Product Form
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error('El título es requerido.');
      return;
    }
    if (!formData.price || isNaN(formData.price) || parseFloat(formData.price) <= 0) {
      toast.error('Ingresa un precio de venta válido.');
      return;
    }
    if (formData.shipping_enabled && (!formData.shipping_price || isNaN(formData.shipping_price) || parseFloat(formData.shipping_price) < 0)) {
      toast.error('Ingresa un costo de envío válido.');
      return;
    }

    let parsedCustomFields = null;
    if (formData.custom_fields_schema.trim()) {
      try {
        parsedCustomFields = JSON.parse(formData.custom_fields_schema);
      } catch (err) {
        toast.error('Esquema de campos personalizados JSON no es válido.');
        return;
      }
    }

    setSaving(true);
    try {
      const priceCents = Math.round(parseFloat(formData.price) * 100);
      const shippingPriceCents = formData.shipping_enabled 
        ? Math.round(parseFloat(formData.shipping_price) * 100) 
        : 20000;

      const productPayload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        price_cents: priceCents,
        custom_fields_schema: parsedCustomFields,
        shipping_enabled: formData.shipping_enabled,
        shipping_price_cents: shippingPriceCents,
        shipping_details: formData.shipping_details.trim() || null,
        pickup_details: formData.pickup_details.trim() || null,
        is_active: formData.is_active,
      };

      let productId = editingProduct?.id;

      // 1. Insert or Update Product
      if (editingProduct) {
        const { error: prodErr } = await supabase
          .from('products')
          .update(productPayload)
          .eq('id', productId);
        if (prodErr) throw prodErr;
      } else {
        const { data: newProd, error: prodErr } = await supabase
          .from('products')
          .insert({ ...productPayload, pictures_csv: '' })
          .select('id')
          .single();
        if (prodErr) throw prodErr;
        productId = newProd.id;
      }

      // 2. Upload images in order and compile final URLs sequence
      const projectRef = 'aezxnubglexywadbjpgo';
      const finalUrls = [];

      for (let i = 0; i < productImages.length; i++) {
        const item = productImages[i];
        if (item.type === 'existing') {
          finalUrls.push(item.url);
        } else if (item.type === 'new' && item.file) {
          const file = item.file;
          const fileExt = file.name.split('.').pop().toLowerCase();
          const fileName = `products/${productId}/${Date.now()}-${i}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from('pictures')
            .upload(fileName, file, { cacheControl: '3600', upsert: false });

          if (uploadError) throw new Error(`Error subiendo imagen: ${uploadError.message}`);

          const publicUrl = `https://${projectRef}.supabase.co/storage/v1/object/public/pictures/${fileName}`;
          finalUrls.push(publicUrl);
        }
      }

      const finalPicturesCsv = finalUrls.join(',');

      // 3. Update pictures_csv
      const { error: picUpdateErr } = await supabase
        .from('products')
        .update({ pictures_csv: finalPicturesCsv })
        .eq('id', productId);
      if (picUpdateErr) throw picUpdateErr;

      // 4. Update route associations
      // Fetch existing links
      const currentLinks = routeProducts.filter(rp => rp.product_id === productId);
      const currentRouteIds = currentLinks.map(rp => rp.route_id);

      const routesToAdd = formData.selectedRoutes.filter(id => !currentRouteIds.includes(id));
      const routesToRemove = currentRouteIds.filter(id => !formData.selectedRoutes.includes(id));

      // Add new links
      if (routesToAdd.length > 0) {
        const { error: insErr } = await supabase
          .from('route_products')
          .insert(routesToAdd.map(rid => ({
            route_id: rid,
            product_id: productId,
            is_active: true
          })));
        if (insErr) throw insErr;
      }

      // Remove deleted links
      if (routesToRemove.length > 0) {
        const { error: delErr } = await supabase
          .from('route_products')
          .delete()
          .eq('product_id', productId)
          .in('route_id', routesToRemove);
        if (delErr) throw delErr;
      }

      toast.success(editingProduct ? 'Producto actualizado!' : 'Producto creado!');
      setShowFormModal(false);
      fetchData(); // reload
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Error guardando el producto.');
    } finally {
      setSaving(false);
    }
  };

  // Whether the product currently being inspected is linked to at least one route
  const inspectingProductIsRouteTied = useMemo(() => {
    if (!inspectingProduct) return false;
    return routeProducts.some(rp => rp.product_id === inspectingProduct.id);
  }, [inspectingProduct, routeProducts]);

  // Export CSV of product sales
  const handleExportSales = () => {
    if (!inspectingProduct || sales.length === 0) return;
    const header = [
      'Fecha', 'Comprador', 'Email',
      ...(inspectingProductIsRouteTied ? ['Número de participante', 'Nombre en jersey'] : []),
      'Cantidad', 'Unitario (MXN)', 'Subtotal (MXN)',
      'Método de entrega', 'Dirección de envío', 'Respuestas campos personalizados', 'Tipo'
    ];
    const body = sales.map(s => [
      new Date(s.created_at).toLocaleString('es-MX'),
      s.buyer_name,
      s.buyer_email,
      ...(inspectingProductIsRouteTied
        ? [s.participant_number ?? '', s.name_on_jersey || '']
        : []),
      s.quantity,
      (s.unit_price_cents / 100).toFixed(2),
      (s.total_cents / 100).toFixed(2),
      s.delivery_method === 'ship' ? 'Envío a domicilio' : 'Recoger en persona',
      s.shipping_address || '',
      JSON.stringify(s.answers),
      s.type,
    ]);

    const csvContent = [header, ...body].map(r => r.map(val => {
      if (val === null || val === undefined) return '';
      const s = String(val);
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    }).join(',')).join('\n');

    const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ventas_${inspectingProduct.title.toLowerCase().replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Export one row per bundle buyer, alphabetically by cliente/rider and without prices.
  const handleExportBundleSales = () => {
    if (!inspectingBundle) return;

    const bundleItems = inspectingBundle.productIds
      .map(id => products.find(product => product.id === id))
      .filter(Boolean);
    const buyersMap = new Map();

    epSalesRaw.forEach(item => {
      let notes = {};
      if (typeof item.notes === 'string') {
        try { notes = JSON.parse(item.notes); } catch (e) {}
      } else if (typeof item.notes === 'object' && item.notes !== null) {
        notes = item.notes;
      }

      const isPaid = item.event_profile?.payment_status === 'paid' || notes.payment_status === 'paid';
      const matchesBundle = notes.bundle_id === inspectingBundle.id
        || notes.is_bundle === true
        || inspectingBundle.productIds.includes(item.product_id);

      if (!isPaid || !matchesBundle) return;

      const name = notes.nombre
        || item.event_profile?.full_name
        || item.event_profile?.profile?.name
        || 'Participante';
      const email = item.event_profile?.profile?.email || '';
      const key = `${name}_${email}`;

      if (!buyersMap.has(key)) {
        buyersMap.set(key, {
          name,
          email,
          created_at: item.created_at,
          delivery_method: notes.delivery_method || 'pickup',
          shipping_address: notes.shipping_address || '',
          items: [],
        });
      }

      buyersMap.get(key).items.push({
        productTitle: bundleItems.find(product => product.id === item.product_id)?.title || item.product_id,
        details: notes,
      });
    });

    const buyers = Array.from(buyersMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es-MX', { sensitivity: 'base', numeric: true })
    );

    if (buyers.length === 0) {
      toast.info('No hay ventas finalizadas para exportar.');
      return;
    }

    const excludedDetailKeys = [
      'delivery_method', 'shipping_address', 'payment_status', 'is_bundle', 'bundle_id',
    ];
    const isPriceField = key => /price|precio|cost|costo|amount|monto|subtotal|total/i.test(key);
    const header = [
      'Cliente / Rider', 'Email', 'Fecha', 'Artículos comprados',
      'Especificaciones (tallas / nombres)', 'Método de entrega', 'Dirección de envío',
    ];
    const body = buyers.map(buyer => {
      const itemNames = buyer.items.map(item => item.productTitle).join(' | ');
      const specifications = buyer.items.map(item => {
        const details = Object.entries(item.details)
          .filter(([key]) => !excludedDetailKeys.includes(key) && !isPriceField(key))
          .map(([key, value]) => `${key}: ${value}`)
          .join(', ');
        return details ? `${item.productTitle}: ${details}` : '';
      }).filter(Boolean).join(' | ');

      return [
        buyer.name,
        buyer.email,
        new Date(buyer.created_at).toLocaleString('es-MX'),
        itemNames,
        specifications,
        buyer.delivery_method === 'ship' ? 'Envío a domicilio' : 'Recoger en persona',
        buyer.shipping_address,
      ];
    });
    const csvContent = [header, ...body].map(row => row.map(value => {
      if (value === null || value === undefined) return '';
      const stringValue = String(value);
      return /[",\n]/.test(stringValue) ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
    }).join(',')).join('\n');

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ventas_${inspectingBundle.id}_por_cliente.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Head>
        <title>Administrar Productos — NorthBikers</title>
      </Head>
      <ToastContainer />

      <div className="min-h-screen bg-gray-950 text-gray-100 p-6 sm:p-8">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-black bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400 uppercase tracking-tight">
                Productos
              </h1>
              <p className="text-sm text-gray-400 mt-1">Crea, edita y revisa el inventario y las ventas de artículos.</p>
            </div>
            <button
              onClick={handleOpenCreate}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-xl shadow-lg shadow-blue-500/20 hover:shadow-blue-500/40 hover:-translate-y-0.5 active:translate-y-0 transition duration-200"
            >
              Agregar Producto
            </button>
          </div>

          {/* BUNDLES SECTION */}
          {BUNDLES_DEFINITIONS.length > 0 && (
            <div className="mb-12">
              <div className="flex items-center gap-3 mb-4">
                <span className="flex h-3 w-3 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
                </span>
                <h2 className="text-xl font-black text-amber-400 uppercase tracking-tight">
                  Paquetes & Kits Promocionales (Bundles)
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {BUNDLES_DEFINITIONS.map((bundle) => {
                  const bundleItems = bundle.productIds
                    .map(id => products.find(p => p.id === id))
                    .filter(Boolean);

                  const regularTotalPriceCents = bundleItems.reduce((acc, p) => acc + (p.price_cents || 0), 0);
                  const discountedPriceCents = Math.round(regularTotalPriceCents * (1 - bundle.discountPercentage / 100));

                  // Calculate total buyers who bought at least one item of this bundle
                  const bundleSales = epSalesRaw.filter(item => {
                    let notesObj = {};
                    if (typeof item.notes === 'string') {
                      try { notesObj = JSON.parse(item.notes); } catch (e) {}
                    } else if (typeof item.notes === 'object' && item.notes !== null) {
                      notesObj = item.notes;
                    }
                    const isPaid = item.event_profile?.payment_status === 'paid' || notesObj.payment_status === 'paid';
                    const matchesBundle = notesObj.bundle_id === bundle.id || notesObj.is_bundle === true || bundle.productIds.includes(item.product_id);
                    return isPaid && matchesBundle;
                  });

                  // Unique buyers
                  const uniqueBuyersMap = new Map();
                  bundleSales.forEach(item => {
                    let parsed = {};
                    if (typeof item.notes === 'string') {
                      try { parsed = JSON.parse(item.notes); } catch (e) {}
                    } else if (typeof item.notes === 'object' && item.notes !== null) {
                      parsed = item.notes;
                    }
                    const bName = parsed.nombre || item.event_profile?.full_name || item.event_profile?.profile?.name || 'Participante';
                    const bEmail = item.event_profile?.profile?.email || '—';
                    const key = `${bName}_${bEmail}`;
                    if (!uniqueBuyersMap.has(key)) {
                      uniqueBuyersMap.set(key, {
                        name: bName,
                        email: bEmail,
                        itemsBought: [],
                      });
                    }
                    const prodName = bundleItems.find(p => p.id === item.product_id)?.title || item.product_id;
                    uniqueBuyersMap.get(key).itemsBought.push(prodName);
                  });

                  return (
                    <div
                      key={bundle.id}
                      className="bg-gradient-to-br from-gray-900 via-gray-900 to-amber-950/30 border border-amber-500/30 rounded-2xl p-6 shadow-xl relative overflow-hidden flex flex-col justify-between"
                    >
                      <div className="absolute top-0 right-0 bg-amber-500 text-gray-950 font-black text-xs px-4 py-1.5 rounded-bl-xl uppercase tracking-wider">
                        {bundle.discountPercentage}% OFF BUNDLE
                      </div>

                      <div>
                        <span className="text-[10px] font-bold tracking-widest text-amber-400 uppercase">
                          {bundle.subtitle}
                        </span>
                        <h3 className="text-xl font-bold text-white mt-1 mb-2">{bundle.title}</h3>
                        <p className="text-xs text-gray-400 mb-4 leading-relaxed">{bundle.description}</p>

                        <div className="bg-gray-950/80 border border-gray-800 rounded-xl p-4 mb-4">
                          <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider mb-2">
                            Artículos incluidos en el kit ({bundleItems.length}):
                          </h4>
                          <div className="space-y-2">
                            {bundleItems.map(item => (
                              <div key={item.id} className="flex items-center justify-between text-xs border-b border-gray-850/60 pb-1.5 last:border-0 last:pb-0">
                                <span className="text-gray-200 font-medium flex items-center gap-2">
                                  <span className="text-amber-400 font-bold">•</span> {item.title}
                                </span>
                                <span className="text-gray-400 font-mono">
                                  {centsToMoney(item.price_cents)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between border-t border-gray-800 pt-4 mb-4">
                          <div>
                            <span className="text-[10px] text-gray-400 block uppercase font-semibold">Precio Paquete</span>
                            <div className="flex items-baseline gap-2">
                              <span className="text-xl font-black text-emerald-400">{centsToMoney(discountedPriceCents)}</span>
                              <span className="text-xs text-gray-500 line-through">{centsToMoney(regularTotalPriceCents)}</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-gray-400 block uppercase font-semibold">Compradores Únicos</span>
                            <span className="text-lg font-black text-amber-400">{uniqueBuyersMap.size} Clientes</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setInspectingBundle(bundle);
                            setShowBundleModal(true);
                          }}
                          className="w-full bg-amber-500 hover:bg-amber-400 text-gray-950 font-black py-2.5 rounded-xl shadow-lg shadow-amber-500/10 hover:shadow-amber-500/20 transition duration-200 text-xs uppercase tracking-wider"
                        >
                          Ver Ventas de Paquete & Compradores
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-black text-white uppercase tracking-tight">
              Productos Individuales
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center p-20 text-gray-400">Cargando productos…</div>
          ) : products.length === 0 ? (
            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-12 text-center text-gray-400">
              No hay productos registrados. Presiona "Agregar Producto" para comenzar.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {products.map((product) => {
                const isActive = product.is_active !== false;
                const pics = (product.pictures_csv || '')
                  .split(',')
                  .map(s => s.trim())
                  .filter(Boolean);
                const firstPic = pics[0] || null;

                const linkedRoutesCount = routeProducts.filter(rp => rp.product_id === product.id).length;

                const productVariants = Array.isArray(product.custom_fields_schema?.variants)
                  ? product.custom_fields_schema.variants
                  : [];

                return (
                  <div
                    key={product.id}
                    className={`flex flex-col bg-gray-900 border ${isActive ? 'border-gray-800' : 'border-red-900/30 bg-gray-900/30'} rounded-2xl overflow-hidden hover:shadow-xl hover:border-gray-700/80 transition duration-200`}
                  >
                    {/* Thumbnail */}
                    <div className="relative aspect-video w-full bg-gray-950 overflow-hidden border-b border-gray-800">
                      {firstPic ? (
                        <img src={firstPic} alt={product.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-gray-600 text-sm">Sin imagen</div>
                      )}
                      <div className="absolute right-3 top-3 rounded-lg bg-gray-900/90 px-3 py-1.5 text-xs font-black text-white shadow backdrop-blur-md">
                        {centsToMoney(product.price_cents)}
                      </div>
                      {!isActive && (
                        <div className="absolute left-3 top-3 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-black text-white shadow">
                          INACTIVO
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 p-6">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold text-white truncate flex-1">{product.title}</h3>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(product.id)}
                          className="flex items-center justify-center p-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white transition duration-200 border border-gray-700 shrink-0"
                          title="Copiar enlace del producto"
                        >
                          {copiedId === product.id ? (
                            <span className="text-[10px] text-emerald-400 font-bold px-1">¡Copiado!</span>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                            </svg>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-gray-400 mt-2 line-clamp-2 leading-relaxed">
                        {product.description || 'Sin descripción.'}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className="text-[10px] font-bold bg-blue-950 text-blue-300 rounded px-2.5 py-1 border border-blue-900/50">
                          Ventas: {salesCounts[product.id] || 0} unid.
                        </span>
                        <span className="text-[10px] font-bold bg-gray-800 text-gray-300 rounded px-2.5 py-1">
                          Rutas: {linkedRoutesCount}
                        </span>
                        {product.shipping_enabled ? (
                          <span className="text-[10px] font-bold bg-emerald-950 text-emerald-300 rounded px-2.5 py-1 border border-emerald-900/50">
                            Envío: {centsToMoney(product.shipping_price_cents)}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-gray-800 text-gray-400 rounded px-2.5 py-1">
                            Solo Pickup
                          </span>
                        )}
                        {product.custom_fields_schema && (
                          <span className="text-[10px] font-bold bg-purple-950 text-purple-300 rounded px-2.5 py-1 border border-purple-900/50">
                            Custom fields
                          </span>
                        )}
                      </div>

                      {productVariants.length > 0 && (
                        <div className="w-full mt-3 pt-3 border-t border-gray-800 flex flex-wrap gap-1 items-center">
                          <span className="text-[10px] text-gray-400 font-semibold mr-1">Stock Tallas:</span>
                          {productVariants.map((v, i) => (
                            <span key={i} className="text-[10px] font-mono font-bold bg-gray-950 text-emerald-400 border border-gray-800 rounded px-1.5 py-0.5">
                              {v.size}: {v.stock}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="px-6 py-4 bg-gray-950 border-t border-gray-900 flex justify-between gap-2">
                      <button
                        onClick={() => setInspectingProduct(product) || setShowSalesModal(true)}
                        className="flex-1 bg-gray-900 hover:bg-gray-800 text-gray-200 border border-gray-800 text-xs font-bold py-2 rounded-lg transition duration-200 text-center"
                      >
                        Ver Ventas
                      </button>
                      <button
                        onClick={() => handleOpenEdit(product)}
                        className="flex-1 bg-gray-900 hover:bg-gray-800 text-gray-200 border border-gray-800 text-xs font-bold py-2 rounded-lg transition duration-200 text-center"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleToggleActive(product)}
                        className={`px-3 py-2 rounded-lg text-xs font-black transition duration-200 ${
                          isActive
                            ? 'bg-red-950/20 hover:bg-red-950 text-red-400 hover:text-red-200'
                            : 'bg-emerald-950/20 hover:bg-emerald-950 text-emerald-400 hover:text-emerald-200'
                        }`}
                        title={isActive ? 'Desactivar artículo' : 'Activar artículo'}
                      >
                        {isActive ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* FORM MODAL (CREATE / EDIT) */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setShowFormModal(false)} />
          <div className="relative w-full max-w-3xl bg-gray-900 border border-gray-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-gray-800 flex justify-between items-center">
              <h2 className="text-xl font-bold text-white uppercase tracking-tight">
                {editingProduct ? 'Editar Producto' : 'Agregar Producto'}
              </h2>
              <button onClick={() => setShowFormModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Availability */}
              <label className={`flex items-center justify-between gap-4 rounded-xl border p-4 cursor-pointer transition-colors ${
                formData.is_active
                  ? 'bg-emerald-950/20 border-emerald-900/50'
                  : 'bg-red-950/20 border-red-900/50'
              }`}>
                <div>
                  <span className="block text-sm font-bold text-gray-100">Artículo disponible</span>
                  <span className="block mt-1 text-xs text-gray-400">
                    {formData.is_active
                      ? 'El artículo está activo y disponible para compra.'
                      : 'El artículo está desactivado y no se ofrecerá para compra.'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  name="is_active"
                  checked={formData.is_active}
                  onChange={handleInputChange}
                  className="h-5 w-5 shrink-0 rounded border-gray-700 bg-gray-900 text-emerald-500 focus:ring-emerald-500"
                />
              </label>

              {/* Route Associations */}
              <div>
                <label className="block text-sm font-semibold text-gray-300 mb-2">Rutas en las que se ofrece (Opcional)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto bg-gray-950 p-4 border border-gray-800 rounded-xl">
                  {routes.length === 0 ? (
                    <div className="text-xs text-gray-500 p-2">No hay rutas registradas.</div>
                  ) : (
                    routes.map(r => {
                      const checked = formData.selectedRoutes.includes(r.id);
                      return (
                        <label key={r.id} className="flex items-center gap-3 text-xs text-gray-300 cursor-pointer hover:text-white transition-colors py-1">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleRouteToggle(r.id)}
                            className="rounded border-gray-700 bg-gray-900 text-blue-500 focus:ring-blue-500"
                          />
                          <span className="truncate">{r.title || `Ruta ${r.id}`} (ID: {r.id})</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-sm font-semibold text-gray-300 mb-2">Título del Producto</label>
                <input
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={handleInputChange}
                  placeholder="Ej: Sudadera Oficial NB"
                  className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-semibold text-gray-300 mb-2">Descripción</label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  rows="3"
                  placeholder="Detalles sobre materiales, tallas, entrega..."
                  className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm resize-none"
                />
              </div>

              {/* Price */}
              <div>
                <label className="block text-sm font-semibold text-gray-300 mb-2">Precio al público (MXN)</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-gray-500">$</div>
                  <input
                    type="number"
                    name="price"
                    value={formData.price}
                    onChange={handleInputChange}
                    placeholder="0.00"
                    step="0.01"
                    className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-xl pl-8 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
                  />
                </div>
              </div>

              {/* Custom fields schema builder */}
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <label className="block text-sm font-semibold text-gray-300">Campos Personalizados (para el Comprador)</label>
                  <button
                    type="button"
                    onClick={handleAddField}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition"
                  >
                    + Agregar Campo
                  </button>
                </div>
                
                {getCustomFieldsList().length === 0 ? (
                  <div className="text-center p-6 bg-gray-900/50 border border-gray-800 rounded-xl text-gray-500 text-xs">
                    Ningún campo personalizado configurado. (Opcional)
                  </div>
                ) : (
                  <div className="space-y-3">
                    {getCustomFieldsList().map((field, idx) => (
                      <div key={idx} className="bg-gray-900 p-4 border border-gray-800 rounded-xl space-y-3 relative group">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          {/* Label input */}
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] font-semibold text-gray-400 mb-1">Nombre visible (Etiqueta)</label>
                            <input
                              type="text"
                              value={field.label || ''}
                              onChange={(e) => handleUpdateField(idx, 'label', e.target.value)}
                              placeholder="Ej: Talla de Sudadera"
                              className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </div>

                          {/* Type Select */}
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] font-semibold text-gray-400 mb-1">Tipo de Campo</label>
                            <select
                              value={field.type || 'text'}
                              onChange={(e) => handleUpdateField(idx, 'type', e.target.value)}
                              className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                            >
                              <option value="text">Texto</option>
                              <option value="select">Lista de opciones (Select)</option>
                              <option value="number">Número</option>
                              <option value="checkbox">Casilla de verificación</option>
                            </select>
                          </div>

                          {/* Required Checkbox */}
                          <div className="sm:col-span-2 flex items-center justify-start pb-2">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!field.required}
                                onChange={(e) => handleUpdateField(idx, 'required', e.target.checked)}
                                className="rounded border-gray-700 bg-gray-900 text-blue-500 focus:ring-blue-500 h-3.5 w-3.5"
                              />
                              <span className="text-[11px] text-gray-300 font-medium">Requerido</span>
                            </label>
                          </div>

                          {/* Unique Checkbox */}
                          <div className="sm:col-span-2 flex items-center justify-start pb-2">
                            <label className="flex items-center gap-2 cursor-pointer" title="Evita que dos participantes registren el mismo valor para este producto">
                              <input
                                type="checkbox"
                                checked={!!field.unique}
                                onChange={(e) => handleUpdateField(idx, 'unique', e.target.checked)}
                                className="rounded border-gray-700 bg-gray-900 text-blue-500 focus:ring-blue-500 h-3.5 w-3.5"
                              />
                              <span className="text-[11px] text-gray-300 font-medium">No repetir</span>
                            </label>
                          </div>

                          {/* Delete Button */}
                          <div className="sm:col-span-1 flex justify-end pb-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteField(idx)}
                              className="bg-red-950/40 hover:bg-red-900/60 border border-red-900/30 text-red-400 p-1.5 rounded-lg text-xs transition"
                              title="Eliminar campo"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        {/* Options Input (Only shown if type is select) */}
                        {field.type === 'select' && (
                          <div className="pt-2 border-t border-gray-900/50">
                            <label className="block text-[10px] font-semibold text-gray-400 mb-1.5">
                              Opciones del menú desplegable (presiona Enter o Coma para agregar)
                            </label>
                            <div className="flex flex-wrap gap-1.5 p-2 bg-gray-900 border border-gray-800 rounded-lg min-h-[38px] items-center">
                              {(field.options || []).map((opt, optIdx) => (
                                <span
                                  key={optIdx}
                                  className="inline-flex items-center gap-1 bg-blue-900/40 text-blue-300 border border-blue-800/40 px-2 py-0.5 rounded text-xs font-medium"
                                >
                                  {opt}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const updatedOpts = (field.options || []).filter((_, oIdx) => oIdx !== optIdx);
                                      handleUpdateField(idx, 'options_raw', updatedOpts);
                                    }}
                                    className="text-blue-400 hover:text-blue-200 transition text-[10px] font-bold"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ))}
                              
                              <input
                                type="text"
                                placeholder={(field.options || []).length === 0 ? "Escribe una opción y presiona Enter o Coma" : "Agregar opción..."}
                                className="flex-1 bg-transparent text-gray-100 placeholder-gray-500 text-xs focus:outline-none border-none p-0 min-w-[120px]"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ',') {
                                    e.preventDefault();
                                    const val = e.target.value.trim().replace(/,$/, '');
                                    if (val && !(field.options || []).includes(val)) {
                                      const updatedOpts = [...(field.options || []), val];
                                      handleUpdateField(idx, 'options_raw', updatedOpts);
                                    }
                                    e.target.value = '';
                                  }
                                }}
                                onBlur={(e) => {
                                  const val = e.target.value.trim().replace(/,$/, '');
                                  if (val && !(field.options || []).includes(val)) {
                                    const updatedOpts = [...(field.options || []), val];
                                    handleUpdateField(idx, 'options_raw', updatedOpts);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </div>
                          </div>
                        )}
                        
                        {/* Hidden/Helper Name display */}
                        <div className="text-[9px] text-gray-500 mt-1">
                          Clave interna (BD): <code className="bg-gray-900 text-gray-400 px-1 py-0.5 rounded font-mono">{field.name}</code>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Variants & Stock Builder */}
              <div className="space-y-4 pt-4 border-t border-gray-800">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <label className="block text-sm font-semibold text-gray-300">Variantes y Stock por Talla</label>
                    <p className="text-[11px] text-gray-400">Define las tallas disponibles y su inventario inicial.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {getVariantsList().length === 0 && (
                      <button
                        type="button"
                        onClick={handleAddStandardSizes}
                        className="bg-emerald-900/40 hover:bg-emerald-800/60 border border-emerald-800/50 text-emerald-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                      >
                        ⚡ Cargar Tallas Estándar (CH, M, G, XG, XXG)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAddVariant('', 0)}
                      className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition"
                    >
                      + Agregar Talla
                    </button>
                  </div>
                </div>

                {getVariantsList().length === 0 ? (
                  <div className="text-center p-6 bg-gray-900/50 border border-gray-800 rounded-xl text-gray-500 text-xs">
                    No has definido variantes de talla ni stock. (Opcional)
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {getVariantsList().map((variant, idx) => (
                      <div key={idx} className="bg-gray-900 p-3 border border-gray-800 rounded-xl flex items-center gap-3">
                        <div className="flex-1">
                          <label className="block text-[10px] font-semibold text-gray-400 mb-1">Talla</label>
                          <input
                            type="text"
                            value={variant.size || ''}
                            onChange={(e) => handleUpdateVariant(idx, 'size', e.target.value)}
                            placeholder="Ej: CH, M, 42, etc."
                            className="w-full bg-gray-800 text-gray-100 border border-gray-700 rounded-lg px-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>

                        <div className="w-28">
                          <label className="block text-[10px] font-semibold text-gray-400 mb-1">Stock</label>
                          <input
                            type="number"
                            min="0"
                            value={variant.stock !== undefined ? variant.stock : 0}
                            onChange={(e) => handleUpdateVariant(idx, 'stock', e.target.value)}
                            placeholder="0"
                            className="w-full bg-gray-800 text-emerald-400 font-black border border-gray-700 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 text-right"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteVariant(idx)}
                          className="self-end mb-1 bg-red-950/40 hover:bg-red-900/60 border border-red-900/30 text-red-400 p-1.5 rounded-lg text-xs transition"
                          title="Eliminar talla"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                
                {getVariantsList().length > 0 && (
                  <div className="flex justify-between items-center text-xs text-gray-400 bg-gray-900/60 px-4 py-2 border border-gray-800 rounded-xl">
                    <span>Total de tallas: <strong className="text-white">{getVariantsList().length}</strong></span>
                    <span>Stock Total Combinado: <strong className="text-emerald-400">{getVariantsList().reduce((sum, v) => sum + (Number(v.stock) || 0), 0)} unidades</strong></span>
                  </div>
                )}
              </div>

              {/* Shipping toggle */}
              <div className="bg-gray-900 p-4 border border-gray-800 rounded-xl space-y-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="shipping_enabled"
                    checked={formData.shipping_enabled}
                    onChange={handleInputChange}
                    className="rounded border-gray-700 bg-gray-900 text-blue-500 focus:ring-blue-500"
                  />
                  <span className="text-sm font-bold text-gray-200">Habilitar opción de envío a domicilio</span>
                </label>

                {formData.shipping_enabled && (
                  <div className="space-y-4 pt-2 border-t border-gray-900 animate-in slide-in-from-top-2 duration-200">
                    <div>
                      <label className="block text-xs font-semibold text-gray-400 mb-1">Costo de envío (MXN)</label>
                      <input
                        type="number"
                        name="shipping_price"
                        value={formData.shipping_price}
                        onChange={handleInputChange}
                        placeholder="200.00"
                        className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-lg px-3 py-2 focus:outline-none text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-400 mb-1">Detalles o Plazos de Envío</label>
                      <textarea
                        name="shipping_details"
                        value={formData.shipping_details}
                        onChange={handleInputChange}
                        rows="2"
                        placeholder="Ej: Se envía por DHL 5 días hábiles después del evento."
                        className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-lg px-3 py-2 focus:outline-none text-xs resize-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">Detalles de Entrega / Recoger en Persona</label>
                  <textarea
                    name="pickup_details"
                    value={formData.pickup_details}
                    onChange={handleInputChange}
                    rows="2"
                    placeholder="Ej: Recoger en el hotel sede el viernes de 17:00 a 20:00 hrs."
                    className="w-full bg-gray-900 text-gray-100 border border-gray-800 rounded-lg px-3 py-2 focus:outline-none text-xs resize-none"
                  />
                </div>
              </div>

              {/* Images */}
              <div>
                <div className="flex flex-wrap items-center justify-between mb-2 gap-2">
                  <label className="block text-sm font-semibold text-gray-300">Imágenes del Producto</label>
                  {productImages.length > 1 && (
                    <span className="text-[11px] text-blue-400 font-medium bg-blue-950/40 px-2.5 py-1 rounded-lg border border-blue-800/40">
                      💡 Reordena usando las flechas (← →) o arrastrando las fotos
                    </span>
                  )}
                </div>

                <div className="flex justify-center px-6 pt-5 pb-6 border-2 border-gray-800 border-dashed rounded-xl hover:border-blue-500 hover:bg-gray-950 transition-colors">
                  <div className="space-y-1 text-center">
                    <svg className="mx-auto h-10 w-10 text-gray-500" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                      <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <div className="flex text-xs text-gray-400 justify-center">
                      <label htmlFor="file-upload" className="relative cursor-pointer font-semibold text-blue-400 hover:text-blue-300">
                        <span>Sube imágenes</span>
                        <input id="file-upload" name="file-upload" type="file" className="sr-only" multiple accept="image/*" onChange={handleFileChange} />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Interactive Reorderable Grid */}
                {productImages.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {productImages.map((imgItem, index) => {
                      const isFirst = index === 0;
                      const isLast = index === productImages.length - 1;
                      const isDragging = draggedIndex === index;

                      return (
                        <div
                          key={imgItem.id || `img-${index}`}
                          draggable
                          onDragStart={(e) => handleDragStart(e, index)}
                          onDragOver={(e) => handleDragOver(e, index)}
                          onDrop={(e) => handleDrop(e, index)}
                          className={`relative group rounded-xl overflow-hidden border transition-all duration-200 aspect-square select-none cursor-grab active:cursor-grabbing ${
                            isDragging ? 'opacity-40 border-blue-500 scale-95' : 'border-gray-800 hover:border-gray-600 bg-gray-900'
                          }`}
                        >
                          <img src={imgItem.url} alt={`Imagen ${index + 1}`} className="w-full h-full object-cover pointer-events-none" />

                          {/* Badge for Position / Principal */}
                          <div className="absolute top-2 left-2 flex items-center gap-1">
                            <span className={`text-[10px] px-2 py-0.5 rounded-md shadow-md backdrop-blur-md ${
                              isFirst
                                ? 'bg-amber-500 text-black border border-amber-300 font-black'
                                : 'bg-black/70 text-gray-200 border border-white/10 font-bold'
                            }`}>
                              {isFirst ? '⭐ Principal' : `#${index + 1}`}
                            </span>
                            {imgItem.type === 'new' && (
                              <span className="bg-blue-600/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
                                Nueva
                              </span>
                            )}
                          </div>

                          {/* Overlay Controls */}
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2">
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveImage(index)}
                                className="bg-red-600/90 text-white w-7 h-7 rounded-lg text-xs font-bold hover:bg-red-600 flex items-center justify-center transition shadow-lg"
                                title="Eliminar imagen"
                              >
                                ✕
                              </button>
                            </div>

                            {/* Action Bar for Reordering */}
                            <div className="flex items-center justify-between bg-gray-900/90 border border-gray-700/80 rounded-lg p-1 text-white backdrop-blur-sm">
                              <button
                                type="button"
                                disabled={isFirst}
                                onClick={() => handleMoveImage(index, -1)}
                                className="w-7 h-7 rounded flex items-center justify-center hover:bg-gray-700 disabled:opacity-20 disabled:hover:bg-transparent text-xs font-bold"
                                title="Mover hacia atrás"
                              >
                                ←
                              </button>

                              <span className="text-[10px] font-bold text-gray-300">
                                {index + 1} / {productImages.length}
                              </span>

                              <button
                                type="button"
                                disabled={isLast}
                                onClick={() => handleMoveImage(index, 1)}
                                className="w-7 h-7 rounded flex items-center justify-center hover:bg-gray-700 disabled:opacity-20 disabled:hover:bg-transparent text-xs font-bold"
                                title="Mover hacia adelante"
                              >
                                →
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>

            <div className="px-6 py-4 bg-gray-900 border-t border-gray-800 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="bg-gray-900 hover:bg-gray-800 border border-gray-800 px-6 py-2.5 rounded-xl text-sm font-semibold transition"
              >
                Cancelar
              </button>
              <button
                onClick={handleSubmit}
                disabled={saving}
                className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-blue-500/20 transition disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Guardar Producto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SALES INSPECTION MODAL */}
      {showSalesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setShowSalesModal(false)} />
          <div className="relative w-full max-w-5xl bg-gray-900 border border-gray-800 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-gray-800 flex justify-between items-center bg-gray-950">
              <div>
                <h2 className="text-xl font-bold text-white uppercase tracking-tight truncate max-w-md">
                  Ventas: {inspectingProduct?.title}
                </h2>
                <p className="text-xs text-gray-400 mt-1">Inspección de ventas acumuladas en inscripciones y compras directas.</p>
              </div>
              <button onClick={() => setShowSalesModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            <div className="flex-1 overflow-auto p-6">
              {loadingSales ? (
                <div className="flex justify-center p-12 text-gray-400">Cargando transacciones…</div>
              ) : sales.length === 0 ? (
                <div className="text-center p-12 text-gray-400 bg-gray-950 border border-gray-850 rounded-xl">
                  Aún no se registran compras para este artículo.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* KPI cards */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl">
                      <span className="text-[10px] text-gray-400 font-bold uppercase">Unidades Vendidas</span>
                      <h4 className="text-2xl font-black text-white mt-1">
                        {sales.reduce((sum, item) => sum + item.quantity, 0)} u.
                      </h4>
                    </div>
                    <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl">
                      <span className="text-[10px] text-gray-400 font-bold uppercase">Ingresos Brutos</span>
                      <h4 className="text-2xl font-black text-emerald-400 mt-1">
                        {centsToMoney(sales.reduce((sum, item) => sum + item.total_cents, 0))}
                      </h4>
                    </div>
                    <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl flex items-center justify-center">
                      <button
                        onClick={handleExportSales}
                        className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-lg text-xs transition duration-200"
                      >
                        Exportar a CSV
                      </button>
                    </div>
                  </div>

                  {/* Sales Table */}
                  <div className="border border-gray-850 rounded-xl overflow-hidden">
                    <table className="min-w-full text-xs text-left bg-gray-950">
                      <thead className="bg-gray-900 border-b border-gray-850 text-gray-300 font-bold">
                        <tr>
                          <th className="px-4 py-3">Fecha</th>
                          <th className="px-4 py-3">Comprador</th>
                          {inspectingProductIsRouteTied && (
                            <>
                              <th className="px-4 py-3">No. Participante</th>
                              <th className="px-4 py-3">Nombre en Jersey</th>
                            </>
                          )}
                          <th className="px-4 py-3">Cant.</th>
                          <th className="px-4 py-3">Monto</th>
                          <th className="px-4 py-3">Entrega</th>
                          <th className="px-4 py-3">Dirección</th>
                          <th className="px-4 py-3">Campos Personalizados</th>
                          <th className="px-4 py-3 text-right">Canal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-850 text-gray-300">
                        {sales.map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {new Date(item.created_at).toLocaleString('es-MX')}
                            </td>
                            <td className="px-4 py-3">
                              <span className="block font-bold text-white">{item.buyer_name}</span>
                              <span className="text-[10px] text-gray-400">{item.buyer_email}</span>
                            </td>
                            {inspectingProductIsRouteTied && (
                              <>
                                <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-yellow-500">
                                  {item.participant_number != null && item.participant_number > 0
                                    ? `#${item.participant_number}`
                                    : '—'}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap text-white font-semibold">
                                  {item.name_on_jersey || '—'}
                                </td>
                              </>
                            )}
                            <td className="px-4 py-3 font-semibold">{item.quantity}</td>
                            <td className="px-4 py-3 whitespace-nowrap text-emerald-400 font-bold">
                              {centsToMoney(item.total_cents)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                item.delivery_method === 'ship' 
                                  ? 'bg-blue-900/30 text-blue-300 border border-blue-800/40' 
                                  : 'bg-amber-900/30 text-amber-300 border border-amber-800/40'
                              }`}>
                                {item.delivery_method === 'ship' ? 'Envío' : 'Pickup'}
                              </span>
                            </td>
                            <td className="px-4 py-3 max-w-[200px] truncate" title={item.shipping_address}>
                              {item.shipping_address || '—'}
                            </td>
                            <td className="px-4 py-3 font-mono text-[10px] max-w-[200px] truncate" title={JSON.stringify(item.answers)}>
                              {Object.keys(item.answers).length > 0 ? (
                                Object.entries(item.answers).map(([key, val]) => `${key}: ${val}`).join(' | ')
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-4 py-3 text-right text-gray-400 whitespace-nowrap">{item.type}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-gray-950 border-t border-gray-850 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSalesModal(false)}
                className="bg-gray-900 hover:bg-gray-850 border border-gray-800 px-6 py-2 rounded-xl text-sm font-semibold transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BUNDLE SALES MODAL */}
      {showBundleModal && inspectingBundle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80" onClick={() => setShowBundleModal(false)} />
          <div className="relative w-full max-w-5xl bg-gray-900 border border-amber-500/30 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-800 flex justify-between items-center bg-gray-950">
              <div>
                <span className="text-[10px] font-bold tracking-widest text-amber-400 uppercase">
                  Ventas de Paquete Promocional
                </span>
                <h2 className="text-xl font-black text-white uppercase tracking-tight">
                  {inspectingBundle.title}
                </h2>
              </div>
              <button onClick={() => setShowBundleModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {(() => {
                const bundleItems = inspectingBundle.productIds
                  .map(id => products.find(p => p.id === id))
                  .filter(Boolean);

                const bundleSales = epSalesRaw.filter(item => {
                  let notesObj = {};
                  if (typeof item.notes === 'string') {
                    try { notesObj = JSON.parse(item.notes); } catch (e) {}
                  } else if (typeof item.notes === 'object' && item.notes !== null) {
                    notesObj = item.notes;
                  }
                  const isPaid = item.event_profile?.payment_status === 'paid' || notesObj.payment_status === 'paid';
                  const matchesBundle = notesObj.bundle_id === inspectingBundle.id || notesObj.is_bundle === true || inspectingBundle.productIds.includes(item.product_id);
                  return isPaid && matchesBundle;
                });

                if (bundleSales.length === 0) {
                  return (
                    <div className="text-center p-12 text-gray-500">
                      No se han registrado ventas finalizadas para este paquete.
                    </div>
                  );
                }

                // Map sales per product in bundle
                const salesPerProduct = {};
                bundleItems.forEach(prod => {
                  salesPerProduct[prod.id] = bundleSales.filter(s => s.product_id === prod.id);
                });

                // Unique buyers map
                const buyersMap = new Map();
                bundleSales.forEach(item => {
                  let parsed = {};
                  if (typeof item.notes === 'string') {
                    try { parsed = JSON.parse(item.notes); } catch (e) {}
                  } else if (typeof item.notes === 'object' && item.notes !== null) {
                    parsed = item.notes;
                  }
                  const bName = parsed.nombre || item.event_profile?.full_name || item.event_profile?.profile?.name || 'Participante';
                  const bEmail = item.event_profile?.profile?.email || '—';
                  const key = `${bName}_${bEmail}`;
                  if (!buyersMap.has(key)) {
                    buyersMap.set(key, {
                      name: bName,
                      email: bEmail,
                      delivery_method: parsed.delivery_method || item.notes?.delivery_method || 'pickup',
                      shipping_address: parsed.shipping_address || '',
                      created_at: item.created_at,
                      items: [],
                    });
                  }
                  const prodName = bundleItems.find(p => p.id === item.product_id)?.title || item.product_id;
                  buyersMap.get(key).items.push({
                    productId: item.product_id,
                    productTitle: prodName,
                    price_cents: item.unit_price_cents,
                    details: parsed,
                  });
                });

                const uniqueBuyers = Array.from(buyersMap.values());

                return (
                  <div className="space-y-8">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl">
                        <span className="text-[10px] text-gray-400 font-bold uppercase">Compradores Únicos</span>
                        <h4 className="text-2xl font-black text-amber-400 mt-1">{uniqueBuyers.length} RIDER(S)</h4>
                      </div>
                      <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl">
                        <span className="text-[10px] text-gray-400 font-bold uppercase">Total Artículos Entregables</span>
                        <h4 className="text-2xl font-black text-blue-400 mt-1">{bundleSales.length} Artículos</h4>
                      </div>
                      <div className="bg-gray-950 border border-gray-850 p-4 rounded-xl">
                        <span className="text-[10px] text-gray-400 font-bold uppercase">Monto Total Recaudado</span>
                        <h4 className="text-2xl font-black text-emerald-400 mt-1">
                          {centsToMoney(bundleSales.reduce((acc, s) => acc + (s.unit_price_cents || 0), 0))}
                        </h4>
                      </div>
                    </div>

                    {/* Breakdown per Item */}
                    <div>
                      <h3 className="text-sm font-bold text-gray-200 uppercase tracking-wider mb-3">
                        Desglose de Ventas por Artículos del Kit
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {bundleItems.map(item => {
                          const count = (salesPerProduct[item.id] || []).length;
                          return (
                            <div key={item.id} className="bg-gray-950 border border-gray-800 p-3 rounded-xl">
                              <span className="text-xs font-semibold text-gray-300 line-clamp-1">{item.title}</span>
                              <div className="flex justify-between items-baseline mt-2">
                                <span className="text-lg font-black text-white">{count} unid.</span>
                                <span className="text-[10px] text-emerald-400 font-bold font-mono">
                                  {centsToMoney(count * (item.price_cents || 0))}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Customers List */}
                    <div>
                      <h3 className="text-sm font-bold text-gray-200 uppercase tracking-wider mb-3">
                        Lista de Clientes que compraron el Paquete ({uniqueBuyers.length})
                      </h3>
                      <div className="border border-gray-800 rounded-xl overflow-hidden bg-gray-950">
                        <table className="min-w-full text-xs text-left">
                          <thead className="bg-gray-900 border-b border-gray-800 text-gray-300 font-bold">
                            <tr>
                              <th className="px-4 py-3">Cliente / Rider</th>
                              <th className="px-4 py-3">Artículos Comprados</th>
                              <th className="px-4 py-3">Especificaciones (Tallas / Nombres)</th>
                              <th className="px-4 py-3">Entrega</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-850 text-gray-300">
                            {uniqueBuyers.map((b, idx) => (
                              <tr key={idx}>
                                <td className="px-4 py-3">
                                  <span className="block font-bold text-white">{b.name}</span>
                                  <span className="text-[10px] text-gray-400">{b.email}</span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    {b.items.map((it, i) => (
                                      <span key={i} className="text-[10px] font-bold bg-amber-950/40 text-amber-300 border border-amber-800/40 rounded px-2 py-0.5">
                                        {it.productTitle}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-[10px]">
                                  {b.items.map((it, i) => {
                                    const detailsStr = Object.entries(it.details)
                                      .filter(([k]) => !['delivery_method', 'shipping_address', 'payment_status', 'is_bundle', 'bundle_id'].includes(k))
                                      .map(([k, v]) => `${k}: ${v}`)
                                      .join(', ');
                                    return detailsStr ? (
                                      <div key={i} className="text-gray-300">
                                        <span className="font-bold text-gray-400">{it.productTitle}:</span> {detailsStr}
                                      </div>
                                    ) : null;
                                  })}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    b.delivery_method === 'ship'
                                      ? 'bg-blue-900/30 text-blue-300 border border-blue-800/40'
                                      : 'bg-amber-900/30 text-amber-300 border border-amber-800/40'
                                  }`}>
                                    {b.delivery_method === 'ship' ? 'Envío' : 'Pickup'}
                                  </span>
                                  {b.shipping_address && (
                                    <div className="text-[10px] text-gray-400 max-w-[150px] truncate mt-0.5" title={b.shipping_address}>
                                      {b.shipping_address}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-6 py-4 bg-gray-950 border-t border-gray-800 flex justify-end gap-3">
              <button
                type="button"
                onClick={handleExportBundleSales}
                className="bg-emerald-600 hover:bg-emerald-500 px-6 py-2 rounded-xl text-sm font-bold text-white transition"
              >
                Descargar CSV
              </button>
              <button
                type="button"
                onClick={() => setShowBundleModal(false)}
                className="bg-gray-900 hover:bg-gray-800 border border-gray-800 px-6 py-2 rounded-xl text-sm font-semibold transition"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
