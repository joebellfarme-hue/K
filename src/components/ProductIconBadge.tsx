import React, { useEffect, useState } from 'react';
import {
  Apple,
  Beef,
  Coffee,
  Cookie,
  CupSoda,
  Egg,
  FileText,
  Fish,
  HelpCircle,
  Milk,
  Package,
  Receipt,
  ShoppingBasket,
  Sparkles,
  Wheat,
} from 'lucide-react';
import { InventoryItem } from '../types';

interface ProductIconBadgeProps {
  category?: string;
  name?: string;
  specialId?: 'unk' | 'c';
  size?: 'sm' | 'md' | 'lg';
}

interface ProductThumbnailProps extends ProductIconBadgeProps {
  item?: Partial<Pick<InventoryItem, 'imageData' | 'imageUrl' | 'category' | 'name'>> | null;
  imageData?: string;
  imageUrl?: string;
  className?: string;
}

interface BadgeVisual {
  Icon: React.ComponentType<{ className?: string }>;
  containerClass: string;
}

function resolveProductVisual(
  category = '',
  name = '',
  specialId?: 'unk' | 'c'
): BadgeVisual {
  if (specialId === 'unk') {
    return {
      Icon: HelpCircle,
      containerClass: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  if (specialId === 'c') {
    return {
      Icon: Receipt,
      containerClass: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }

  const hay = `${category} ${name}`.toLowerCase();

  // Carnes, pollo, pescado
  if (/(pescado|at[uú]n|sardina|camar[oó]n|marisc)/.test(hay)) {
    return {
      Icon: Fish,
      containerClass: 'bg-sky-50 text-sky-700 border-sky-200',
    };
  }
  if (/(carne|pollo|res|cerdo|chuleta|molida|bistec|costilla|pechuga|mortadela|jam[oó]n|salchicha|chorizo|tocineta)/.test(hay)) {
    return {
      Icon: Beef,
      containerClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }

  // Lácteos y huevos / charcutería
  if (/(huevo|cart[oó]n de huevo)/.test(hay)) {
    return {
      Icon: Egg,
      containerClass: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  if (/(leche|queso|mantequilla|margarina|yogurt|suero|crema|l[aá]cteo|charcuter)/.test(hay)) {
    return {
      Icon: Milk,
      containerClass: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }

  // Café / té / bebidas calientes
  if (/(caf[eé]|nescaf[eé]|chocolate caliente|t[eé] |cacao)/.test(hay)) {
    return {
      Icon: Coffee,
      containerClass: 'bg-orange-50 text-orange-800 border-orange-200',
    };
  }

  // Bebidas / refrescos / jugos / agua
  if (/(bebida|refresco|pepsi|coca|malta|jugo|agua|cerveza|polar|gaseosa|energizante|gatorade)/.test(hay)) {
    return {
      Icon: CupSoda,
      containerClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    };
  }

  // Frutas y verduras
  if (/(fruta|verdura|hortaliza|tomate|cebolla|papa|pl[aá]tano|cambur|lim[oó]n|naranja|manzana|aguacate|ajo|piment[oó]n|yuca|zanahoria|lechuga)/.test(hay)) {
    return {
      Icon: Apple,
      containerClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }

  // Panadería / confitería / snacks
  if (/(confiter|panader|pan |galleta|dorito|snack|dulce|caramelo|chupeta|chocolate|torta|pastel|chucher|pepito|cheese)/.test(hay)) {
    return {
      Icon: Cookie,
      containerClass: 'bg-pink-50 text-pink-700 border-pink-200',
    };
  }

  // Harinas, granos, cereales, pasta, arroz
  if (/(harina|arroz|pasta|espagueti|grano|caraota|lenteja|avena|ma[ií]z|trigo|cereal|az[uú]car|panela)/.test(hay)) {
    return {
      Icon: Wheat,
      containerClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }

  // Limpieza / higiene
  if (/(limpieza|higiene|jab[oó]n|cloro|detergente|ace|desinfectante|suavizante|papel|champ[uú]|shampoo|crema dental|esponja)/.test(hay)) {
    return {
      Icon: Sparkles,
      containerClass: 'bg-teal-50 text-teal-700 border-teal-200',
    };
  }

  // Papelería / oficina
  if (/(papeler|hoja|cartulina|cuaderno|l[aá]piz|bol[ií]grafo|marcador|pega|carpeta|tijera|sobre)/.test(hay)) {
    return {
      Icon: FileText,
      containerClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    };
  }

  // Víveres generales
  if (/(v[ií]vere|aceite|salsa|mayonesa|sal |vinagre|enlatado|condimento|comida|alimento)/.test(hay)) {
    return {
      Icon: ShoppingBasket,
      containerClass: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }

  return {
    Icon: Package,
    containerClass: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

export const ProductIconBadge: React.FC<ProductIconBadgeProps> = ({
  category = '',
  name = '',
  specialId,
  size = 'md',
}) => {
  const { Icon, containerClass } = resolveProductVisual(category, name, specialId);
  const boxDims =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-9 h-9 rounded-xl';
  const iconDims = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-[18px] h-[18px]';

  return (
    <span
      aria-hidden="true"
      className={`${boxDims} ${containerClass} border inline-flex items-center justify-center shrink-0`}
    >
      <Icon className={iconDims} />
    </span>
  );
};

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  item,
  imageData,
  imageUrl,
  category,
  name,
  specialId,
  size = 'md',
  className = '',
}) => {
  const resolvedSrc = (imageData || item?.imageData || imageUrl || item?.imageUrl || '').trim();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const resolvedCat = category || item?.category || '';
  const resolvedName = name || item?.name || '';

  if (resolvedSrc && !imgFailed && !specialId) {
    const boxDims =
      size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-12 h-12 rounded-xl' : 'w-9 h-9 rounded-xl';
    return (
      <span
        className={`${boxDims} border border-slate-200 bg-white overflow-hidden inline-flex items-center justify-center shrink-0 shadow-2xs ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={resolvedName || 'Producto'}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </span>
    );
  }

  return (
    <ProductIconBadge
      category={resolvedCat}
      name={resolvedName}
      specialId={specialId}
      size={size}
    />
  );
};
