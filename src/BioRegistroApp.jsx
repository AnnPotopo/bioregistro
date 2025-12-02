import React, { useState, useEffect, useRef, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  doc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import {
  Trees, Sprout, Map as MapIcon, FileText, CheckCircle,
  XCircle, LogOut, Navigation,
  BarChart2, Camera, Eye, Printer
} from 'lucide-react';

// --- CONFIGURACIÓN DE FIREBASE ---
const firebaseConfig = {
  apiKey: "AIzaSyDwdENoSqlK0OUOTpzGazYsMykw2PGw2BA",
  authDomain: "bioregistro-49f4c.firebaseapp.com",
  projectId: "bioregistro-49f4c",
  storageBucket: "bioregistro-49f4c.firebasestorage.app",
  messagingSenderId: "31349664650",
  appId: "1:31349664650:web:1d3ed2e363d82336323673",
  measurementId: "G-7XCSLVC1Z5"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = 'default-app-id';

// --- UTILIDADES ---

const MASTER_DATA = {
  estados: ["Nuevo León", "Tamaulipas", "Coahuila"],
  municipios: {
    "Nuevo León": ["Sabinas Hidalgo", "Monterrey", "San Nicolás", "Villaldama"],
    "Tamaulipas": ["Nuevo Laredo", "Reynosa"],
    "Coahuila": ["Saltillo", "Monclova"]
  },
  especies: {
    arbol: ["Encino Siempreverde", "Mezquite", "Ebano", "Anacahuita", "Huizache"],
    planta: ["Cenizo", "Lantana", "Salvia", "Yucca"]
  }
};

const DEMO_OBSERVATIONS = [
  {
    id: "demo-1",
    type: "arbol",
    commonName: "Encino",
    scientificName: "Quercus virginiana",
    family: "Fagaceae",
    condition: "Excelente",
    height: "6",
    dap: "35",
    lat: 26.5091,
    lng: -100.1542,
    municipio: "Sabinas Hidalgo",
    colonia: "Centro",
    soilType: "Franco",
    notes: "Árbol maduro en buen estado, sombra amplia.",
    status: "aceptado",
    photos: [],
    userId: "demo-user",
    userName: "Usuario Demo",
    reviewerComment: "Ejemplo validado",
    createdAt: new Date().toISOString(),
    reviewedBy: "demo-reviewer",
    reviewedAt: new Date().toISOString()
  },
  {
    id: "demo-2",
    type: "planta",
    commonName: "Salvia",
    scientificName: "Salvia sp.",
    family: "Lamiaceae",
    condition: "Buena",
    height: "1.2",
    dap: "",
    lat: 26.5035,
    lng: -100.169,
    municipio: "Sabinas Hidalgo",
    colonia: "Las Misiones",
    soilType: "Arenoso",
    notes: "Floración abundante, observado en borde de camino.",
    status: "pendiente",
    photos: [],
    userId: "demo-user",
    userName: "Usuario Demo",
    reviewerComment: "",
    createdAt: new Date().toISOString()
  }
];

const compressImage = async (file) => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const scaleSize = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH;
        canvas.height = img.height * scaleSize;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
    };
  });
};

// --- COMPONENTES UI ---

const Button = ({ children, onClick, variant = 'primary', className = '', ...props }) => {
  const baseStyle = "px-4 py-2 rounded-md font-medium transition-all duration-200 flex items-center justify-center gap-2";
  const variants = {
    primary: "bg-emerald-800 text-white hover:bg-emerald-900 shadow-sm",
    secondary: "bg-stone-200 text-stone-800 hover:bg-stone-300",
    outline: "border border-emerald-800 text-emerald-800 hover:bg-emerald-50",
    danger: "bg-red-100 text-red-700 hover:bg-red-200",
    ghost: "text-stone-600 hover:bg-stone-100"
  };
  return (
    <button className={`${baseStyle} ${variants[variant]} ${className}`} onClick={onClick} {...props}>
      {children}
    </button>
  );
};

const Card = ({ children, className = '' }) => (
  <div className={`bg-white rounded-lg border border-stone-200 shadow-sm ${className}`}>
    {children}
  </div>
);

const Badge = ({ status }) => {
  const styles = {
    pendiente: "bg-yellow-100 text-yellow-800 border-yellow-200",
    aceptado: "bg-emerald-100 text-emerald-800 border-emerald-200",
    rechazado: "bg-red-100 text-red-800 border-red-200"
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${styles[status] || styles.pendiente} uppercase tracking-wider`}>
      {status}
    </span>
  );
};

// --- COMPONENTE MAPA INTERACTIVO (CANVAS SIMULADO) ---
const InteractiveMap = ({ mode = 'view', markers = [], onMarkerAdd, onMarkerMove, onMarkerClick, centerUser = false, showDistribution = false }) => {
  const mapRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [activePin, setActivePin] = useState(null);

  const SABINAS_LAT = 26.5000;
  const SABINAS_LNG = -100.1667;

  const latLngToPx = (lat, lng) => {
    const zoomFactor = 2000 * scale;
    const x = (lng - SABINAS_LNG) * zoomFactor + 400 + offset.x;
    const y = (SABINAS_LAT - lat) * zoomFactor + 300 + offset.y;
    return { x, y };
  };

  const pxToLatLng = (x, y) => {
    const zoomFactor = 2000 * scale;
    const lng = ((x - offset.x - 400) / zoomFactor) + SABINAS_LNG;
    const lat = SABINAS_LAT - ((y - offset.y - 300) / zoomFactor);
    return { lat, lng };
  };

  const handleMouseDown = (e) => {
    if (activePin !== null) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handleMouseMove = (e) => {
    if (activePin !== null && mode === 'edit') {
      const rect = mapRef.current.getBoundingClientRect();
      const coords = pxToLatLng(e.clientX - rect.left, e.clientY - rect.top);
      onMarkerMove(activePin, coords);
    } else if (isDragging) {
      setOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    setActivePin(null);
  };

  const handleMapClick = (e) => {
    if (mode !== 'edit' || isDragging || activePin !== null) return;
    const rect = mapRef.current.getBoundingClientRect();
    const coords = pxToLatLng(e.clientX - rect.left, e.clientY - rect.top);
    onMarkerAdd(coords);
  };

  useEffect(() => {
    if (centerUser) {
      const randomOffsetLat = (Math.random() - 0.5) * 0.01;
      const randomOffsetLng = (Math.random() - 0.5) * 0.01;
      setOffset({ x: randomOffsetLat * 10000, y: randomOffsetLng * 10000 });
      alert("Localización simulada activada en Sabinas Hidalgo.");
    }
  }, [centerUser]);

  return (
    <div className="relative w-full h-[500px] bg-[#e6eee5] overflow-hidden rounded-lg border border-stone-300 shadow-inner select-none cursor-crosshair group">
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(#578a5e 1px, transparent 1px)',
          backgroundSize: `${20 * scale}px ${20 * scale}px`,
          transform: `translate(${offset.x % (20 * scale)}px, ${offset.y % (20 * scale)}px)`
        }}
      />

      <div className="absolute top-4 right-4 bg-white/90 p-2 rounded shadow text-xs z-10">
        <div className="font-bold text-stone-700">Sabinas Hidalgo, N.L.</div>
        <div className="text-stone-500">Modo: {mode === 'edit' ? 'Edición (Click para agregar)' : 'Visualización'}</div>
      </div>

      <div
        ref={mapRef}
        className="w-full h-full relative"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={handleMapClick}
      >
        <svg className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-30">
          <path
            d={`M ${-100 + offset.x} ${200 + offset.y} Q ${200 + offset.x} ${400 + offset.y} ${800 + offset.x} ${100 + offset.y}`}
            stroke="#3b82f6" strokeWidth={10 * scale} fill="none"
          />
        </svg>

        {showDistribution && markers.filter(m => m.status === 'aceptado').map((m, i) => {
          const pos = latLngToPx(m.lat, m.lng);
          return (
            <div
              key={`dist-${i}`}
              className="absolute rounded-full bg-emerald-500 blur-xl opacity-20 pointer-events-none"
              style={{
                left: pos.x - (50 * scale),
                top: pos.y - (50 * scale),
                width: 100 * scale,
                height: 100 * scale
              }}
            />
          )
        })}

        {markers.map((marker) => {
          const pos = latLngToPx(marker.lat, marker.lng);
          if (pos.x < -50 || pos.x > 850 || pos.y < -50 || pos.y > 550) return null;

          return (
            <div
              key={marker.id}
              className={`absolute transform -translate-x-1/2 -translate-y-full transition-transform cursor-pointer hover:scale-110 z-20 flex flex-col items-center`}
              style={{ left: pos.x, top: pos.y }}
              onMouseDown={(e) => {
                if (mode === 'edit') {
                  e.stopPropagation();
                  setActivePin(marker.id);
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (onMarkerClick) onMarkerClick(marker);
              }}
            >
              <div className={`p-1 rounded-full shadow-lg ${marker.status === 'aceptado' ? 'bg-emerald-600' : marker.status === 'rechazado' ? 'bg-red-500' : 'bg-yellow-500'}`}>
                {marker.type === 'planta' ? <Sprout size={20} color="white" /> : <Trees size={20} color="white" />}
              </div>
              <span className="bg-black/70 text-white text-[10px] px-1 rounded mt-1 whitespace-nowrap">
                {marker.name || 'Sin nombre'}
              </span>
            </div>
          );
        })}
      </div>

      <div className="absolute bottom-4 right-4 flex flex-col gap-1">
        <Button variant="secondary" className="w-8 h-8 !p-0" onClick={() => setScale(s => Math.min(s * 1.2, 5))}>+</Button>
        <Button variant="secondary" className="w-8 h-8 !p-0" onClick={() => setScale(s => Math.max(s / 1.2, 0.5))}>-</Button>
      </div>
    </div>
  );
};

// --- PANTALLAS PRINCIPALES ---

const WelcomePage = ({ onEnter }) => (
  <div className="min-h-screen bg-[#f3f4f1] flex flex-col font-serif">
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-24 h-24 bg-emerald-800 rounded-full flex items-center justify-center mb-6 shadow-xl">
        <Trees size={48} className="text-white" />
      </div>
      <h1 className="text-5xl font-bold text-stone-800 mb-4 tracking-tight">BioRegistro Sabinas</h1>
      <p className="text-xl text-stone-600 max-w-2xl mb-8 leading-relaxed">
        Una plataforma profesional para el registro, monitoreo y conservación de la flora nativa.
        Contribuye a la ciencia ciudadana con precisión y belleza.
      </p>
      <div className="flex gap-4">
        <Button onClick={onEnter} className="text-lg px-8 py-3 bg-emerald-800 hover:bg-emerald-900 shadow-lg transform hover:-translate-y-1 transition-all">
          Ingresar al Sistema
        </Button>
      </div>
    </div>
    <div className="h-2 bg-gradient-to-r from-emerald-900 via-emerald-700 to-emerald-900 w-full"></div>
  </div>
);

const LoginForm = ({ onLogin, onDemoLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState('');

  const handleAuth = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (isRegister) {
        const userCred = await createUserWithEmailAndPassword(auth, email, password);
        await addDoc(collection(db, 'artifacts', appId, 'users', userCred.user.uid, 'profile'), {
          email: userCred.user.email,
          role: 'Explorador',
          name: email.split('@')[0],
          createdAt: serverTimestamp()
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const demoLogin = async () => {
    onDemoLogin?.();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#e8ebe4] p-4 font-sans">
      <Card className="w-full max-w-md p-8 shadow-xl border-t-4 border-t-emerald-800">
        <h2 className="text-2xl font-bold text-emerald-900 mb-6 font-serif">
          {isRegister ? 'Crear Cuenta' : 'Iniciar Sesión'}
        </h2>
        {error && <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm">{error}</div>}
        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-stone-700">Correo Electrónico</label>
            <input
              type="email"
              required
              className="mt-1 w-full border border-stone-300 rounded-md p-2 focus:ring-2 focus:ring-emerald-500 outline-none"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-700">Contraseña</label>
            <input
              type="password"
              required
              className="mt-1 w-full border border-stone-300 rounded-md p-2 focus:ring-2 focus:ring-emerald-500 outline-none"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full">{isRegister ? 'Registrarse' : 'Entrar'}</Button>
        </form>

        <div className="mt-4 text-center text-sm">
          <button onClick={() => setIsRegister(!isRegister)} className="text-emerald-700 underline">
            {isRegister ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Regístrate'}
          </button>
        </div>

        <div className="mt-6 pt-6 border-t border-stone-200">
          <Button variant="secondary" className="w-full text-xs" onClick={demoLogin}>
            Modo Admin (Demo / Visitante)
          </Button>
        </div>
      </Card>
    </div>
  );
};

// --- FORMULARIO DE REGISTRO DETALLADO ---

const ObservationForm = ({ initialData, onSave, onCancel, user, isReadOnly }) => {
  const [formData, setFormData] = useState(initialData || {
    type: 'arbol',
    commonName: '',
    scientificName: '',
    family: '',
    condition: 'Buena',
    height: '',
    dap: '',
    lat: 0,
    lng: 0,
    municipio: 'Sabinas Hidalgo',
    colonia: '',
    soilType: '',
    notes: '',
    status: 'pendiente',
    photos: []
  });

  const handleImageUpload = async (e) => {
    if (e.target.files && e.target.files[0]) {
      const compressed = await compressImage(e.target.files[0]);
      setFormData(prev => ({
        ...prev,
        photos: [...prev.photos, compressed]
      }));
    }
  };

  const removeImage = (index) => {
    setFormData(prev => ({
      ...prev,
      photos: prev.photos.filter((_, i) => i !== index)
    }));
  };

  return (
    <div className="bg-white p-6 rounded-lg max-w-4xl mx-auto shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex justify-between items-center mb-6 border-b pb-4">
        <h2 className="text-2xl font-serif text-emerald-900 font-bold">
          {isReadOnly ? 'Detalles del Registro' : 'Nueva Observación'}
        </h2>
        {isReadOnly && <Badge status={formData.status} />}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h3 className="font-bold text-stone-700 border-b border-stone-200 pb-1 flex items-center gap-2">
            <Sprout size={18} /> Información Botánica
          </h3>

          <div>
            <label className="block text-sm font-medium">Tipo</label>
            <select
              disabled={isReadOnly}
              className="w-full border rounded p-2 bg-stone-50"
              value={formData.type}
              onChange={e => setFormData({ ...formData, type: e.target.value })}
            >
              <option value="arbol">Árbol</option>
              <option value="planta">Planta</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium">Nombre Común</label>
            <input
              disabled={isReadOnly}
              type="text"
              className="w-full border rounded p-2"
              value={formData.commonName}
              onChange={e => setFormData({ ...formData, commonName: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-sm font-medium">Nombre Científico</label>
            <input
              disabled={isReadOnly}
              type="text"
              className="w-full border rounded p-2 italic text-stone-600"
              value={formData.scientificName}
              onChange={e => setFormData({ ...formData, scientificName: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-sm font-medium">Estado / Condición</label>
            <select
              disabled={isReadOnly}
              className="w-full border rounded p-2"
              value={formData.condition}
              onChange={e => setFormData({ ...formData, condition: e.target.value })}
            >
              <option>Excelente</option>
              <option>Buena</option>
              <option>Regular</option>
              <option>Mala</option>
              <option>Muerto</option>
            </select>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-bold text-stone-700 border-b border-stone-200 pb-1 flex items-center gap-2">
            <MapIcon size={18} /> Ubicación & Métricas
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-stone-500">Latitud</label>
              <input type="text" disabled className="w-full border rounded p-1 bg-stone-100 text-sm" value={formData.lat.toFixed(6)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-500">Longitud</label>
              <input type="text" disabled className="w-full border rounded p-1 bg-stone-100 text-sm" value={formData.lng.toFixed(6)} />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium">Municipio</label>
            <select
              disabled={isReadOnly}
              className="w-full border rounded p-2"
              value={formData.municipio}
              onChange={e => setFormData({ ...formData, municipio: e.target.value })}
            >
              {MASTER_DATA.municipios["Nuevo León"].map(m => <option key={m}>{m}</option>)}
            </select>
          </div>

          {formData.type === 'arbol' && (
            <div className="grid grid-cols-2 gap-4 bg-emerald-50 p-3 rounded border border-emerald-100">
              <div>
                <label className="block text-sm font-medium">Altura (m)</label>
                <input disabled={isReadOnly} type="number" className="w-full border rounded p-1" value={formData.height} onChange={e => setFormData({ ...formData, height: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium">DAP (cm)</label>
                <input disabled={isReadOnly} type="number" className="w-full border rounded p-1" value={formData.dap} onChange={e => setFormData({ ...formData, dap: e.target.value })} />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 space-y-4">
        <h3 className="font-bold text-stone-700 border-b border-stone-200 pb-1 flex items-center gap-2">
          <Camera size={18} /> Evidencia Fotográfica y Notas
        </h3>

        {!isReadOnly && (
          <div className="flex items-center gap-4">
            <label className="cursor-pointer bg-stone-200 hover:bg-stone-300 px-4 py-2 rounded flex items-center gap-2 transition-colors">
              <Camera size={16} /> Agregar Foto
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
            <span className="text-xs text-stone-500">Se comprimen automáticamente. Máx 3.</span>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto py-2">
          {formData.photos.map((photo, idx) => (
            <div key={idx} className="relative group shrink-0">
              <img src={photo} className="h-24 w-24 object-cover rounded border border-stone-300 shadow-sm" alt="Evidence" />
              {!isReadOnly && (
                <button
                  onClick={() => removeImage(idx)}
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 shadow hover:bg-red-600"
                >
                  <XCircle size={12} />
                </button>
              )}
            </div>
          ))}
          {formData.photos.length === 0 && <div className="text-stone-400 italic text-sm p-4 bg-stone-50 w-full text-center">Sin fotos adjuntas</div>}
        </div>

        <div>
          <label className="block text-sm font-medium">Observaciones Adicionales</label>
          <textarea
            disabled={isReadOnly}
            className="w-full border rounded p-2 h-20"
            placeholder="Detalles sobre el entorno, daños visibles, etc."
            value={formData.notes}
            onChange={e => setFormData({ ...formData, notes: e.target.value })}
          ></textarea>
        </div>
      </div>

      <div className="mt-8 flex justify-end gap-3 pt-4 border-t">
        <Button variant="secondary" onClick={onCancel}>Cerrar</Button>
        {!isReadOnly && <Button onClick={() => onSave(formData)}>Guardar Registro</Button>}
      </div>
    </div>
  );
};

// --- APLICACIÓN PRINCIPAL ---

const BioRegistroApp = () => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [view, setView] = useState('welcome');
  const [userLocation, setUserLocation] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [observations, setObservations] = useState([]);
  const [tempPins, setTempPins] = useState([]);

  const [selectedObs, setSelectedObs] = useState(null);
  const [editingPin, setEditingPin] = useState(null);

  useEffect(() => {
    if (demoMode) return;

    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        if (u.isAnonymous) {
          setUserData({ role: 'Admin', name: 'Usuario Demo', email: 'demo@bioregistro.mx' });
          setView('dashboard');
        } else {
          setUserData({ role: 'Explorador', name: u.email?.split('@')[0], email: u.email });
          setView('dashboard');
        }
      } else {
        setUserData(null);
        setView('welcome');
      }
    });
    return () => unsubscribe();
  }, [demoMode]);

  useEffect(() => {
    if (!user || demoMode) return;

    const q = collection(db, 'artifacts', appId, 'public', 'data', 'observations');

    const unsubscribe = onSnapshot(q,
      (snapshot) => {
        const obsList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setObservations(obsList);
      },
      (error) => console.error("Error fetching obs:", error)
    );

    return () => unsubscribe();
  }, [user, demoMode]);

  const handleDemoLogin = () => {
    setDemoMode(true);
    setUser({ uid: 'demo-user', isAnonymous: true });
    setUserData({ role: 'Admin', name: 'Usuario Demo', email: 'demo@bioregistro.mx' });
    setObservations(DEMO_OBSERVATIONS);
    setView('dashboard');
  };

  const handleLogout = () => {
    if (demoMode) {
      setDemoMode(false);
      setUser(null);
      setUserData(null);
      setObservations([]);
      setTempPins([]);
      setSelectedObs(null);
      setEditingPin(null);
      setView('welcome');
      return;
    }
    signOut(auth);
  };

  const handleCreateObservation = async (data) => {
    if (!user) return;
    try {
      const newObs = {
        ...data,
        id: data.id || crypto.randomUUID?.() || `obs-${Date.now()}`,
        userId: user.uid,
        userName: userData?.name || 'Anónimo',
        createdAt: new Date().toISOString(),
        status: 'pendiente',
        reviewerComment: ''
      };

      if (demoMode) {
        setObservations(prev => [...prev, newObs]);
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'observations'), newObs);
      }
      setTempPins(prev => prev.filter(p => p.id !== data.tempId));
      setView('registry');
    } catch (e) {
      console.error("Error guardando:", e);
      alert("Error al guardar. Intenta de nuevo.");
    }
  };

  const handleUpdateStatus = async (obsId, newStatus, comment = '') => {
    try {
      if (demoMode) {
        setObservations(prev => prev.map(obs =>
          obs.id === obsId
            ? { ...obs, status: newStatus, reviewerComment: comment, reviewedBy: user.uid, reviewedAt: new Date().toISOString() }
            : obs
        ));
      } else {
        const obsRef = doc(db, 'artifacts', appId, 'public', 'data', 'observations', obsId);
        await updateDoc(obsRef, {
          status: newStatus,
          reviewerComment: comment,
          reviewedBy: user.uid,
          reviewedAt: new Date().toISOString()
        });
      }
      setSelectedObs(null);
    } catch (e) {
      console.error(e);
    }
  };

  const visibleObservations = useMemo(() => {
    if (!userData) return [];
    if (userData.role === 'Admin') return observations;
    if (userData.role === 'Revisor') {
      return observations.filter(o => o.municipio === 'Sabinas Hidalgo' || o.userId === user.uid);
    }
    return observations.filter(o => o.userId === user.uid);
  }, [observations, userData, user]);

  const Navbar = () => (
    <nav className="bg-emerald-900 text-white shadow-lg sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 py-3 flex justify-between items-center">
        <div className="flex items-center gap-2 font-serif font-bold text-xl tracking-wide cursor-pointer" onClick={() => setView('dashboard')}>
          <Trees size={24} className="text-emerald-300" />
          <span className="hidden sm:inline">BioRegistro <span className="text-emerald-300">Sabinas</span></span>
        </div>

        <div className="flex items-center gap-1 sm:gap-4 text-sm">
          {userData && (
            <>
              <button onClick={() => setView('collector')} className={`p-2 rounded hover:bg-emerald-800 flex flex-col items-center ${view === 'collector' ? 'bg-emerald-800 text-emerald-200' : ''}`}>
                <Navigation size={20} /> <span className="text-[10px]">Mapa</span>
              </button>
              <button onClick={() => setView('registry')} className={`p-2 rounded hover:bg-emerald-800 flex flex-col items-center ${view === 'registry' ? 'bg-emerald-800 text-emerald-200' : ''}`}>
                <FileText size={20} /> <span className="text-[10px]">Fichas</span>
              </button>
              {userData.role === 'Admin' && (
                <button onClick={() => setView('admin')} className={`p-2 rounded hover:bg-emerald-800 flex flex-col items-center ${view === 'admin' ? 'bg-emerald-800 text-emerald-200' : ''}`}>
                  <BarChart2 size={20} /> <span className="text-[10px]">Datos</span>
                </button>
              )}
            </>
          )}

          <div className="h-8 w-px bg-emerald-800 mx-1"></div>

          {user ? (
            <div className="flex items-center gap-3">
              <div className="text-right hidden sm:block">
                <div className="font-bold leading-tight">{userData?.name}</div>
                <div className="text-xs text-emerald-300 opacity-80">{userData?.role}</div>
              </div>
              <Button variant="ghost" className="!text-emerald-100 hover:bg-emerald-800 !p-2" onClick={handleLogout}>
                <LogOut size={18} />
              </Button>
            </div>
          ) : (
            <Button variant="outline" className="border-white text-white hover:bg-emerald-800" onClick={() => setView('login')}>Entrar</Button>
          )}
        </div>
      </div>
    </nav>
  );

  const CollectorView = () => {
    const handleAddPin = (coords) => {
      const newPin = {
        id: Date.now(),
        lat: coords.lat,
        lng: coords.lng,
        name: 'Nuevo Registro',
        type: 'arbol',
        status: 'draft'
      };
      setTempPins([...tempPins, newPin]);
    };

    const handleMovePin = (id, coords) => {
      setTempPins(tempPins.map(p => p.id === id ? { ...p, ...coords } : p));
    };

    const startForm = (pin) => {
      setEditingPin(pin);
    };

    return (
      <div className="p-4 max-w-7xl mx-auto space-y-4 animate-in fade-in">
        <div className="flex justify-between items-center bg-white p-4 rounded-lg shadow-sm border border-stone-200">
          <div>
            <h2 className="text-xl font-bold text-stone-800 flex items-center gap-2">
              <Navigation className="text-emerald-700" /> Mapa de Recolección
            </h2>
            <p className="text-sm text-stone-500">
              {userLocation ? 'Ubicación activa.' : 'Activa la ubicación para centrar.'} Haz clic en el mapa para marcar avistamientos.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant={userLocation ? "primary" : "secondary"} onClick={() => setUserLocation(!userLocation)}>
              {userLocation ? 'GPS Activo' : 'Activar GPS'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <InteractiveMap
              mode="edit"
              markers={tempPins}
              onMarkerAdd={handleAddPin}
              onMarkerMove={handleMovePin}
              onMarkerClick={startForm}
              centerUser={userLocation}
            />
            <div className="mt-2 text-xs text-stone-500 italic text-center">
              * Arrastra los pines para ajustar la posición. Haz clic en un pin para llenar la ficha.
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-bold text-stone-700 border-b pb-2">Pines Pendientes ({tempPins.length})</h3>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {tempPins.length === 0 && <div className="text-stone-400 text-sm p-4 text-center">No has agregado pines. Haz clic en el mapa.</div>}
              {tempPins.map(pin => (
                <div key={pin.id} className="bg-white p-3 rounded border border-stone-200 shadow-sm flex justify-between items-center hover:bg-stone-50 transition-colors cursor-pointer" onClick={() => startForm(pin)}>
                  <div>
                    <div className="font-bold text-stone-700">{pin.name}</div>
                    <div className="text-xs text-stone-500">{pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}</div>
                  </div>
                  <Button variant="ghost" className="text-emerald-700 text-xs px-2" onClick={(e) => { e.stopPropagation(); startForm(pin); }}>
                    Llenar Ficha
                  </Button>
                  <Button variant="ghost" className="text-red-700 text-xs px-2" onClick={(e) => { e.stopPropagation(); setTempPins(tempPins.filter(p => p.id !== pin.id)); }}>
                    <XCircle size={14} />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {editingPin && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-4xl max-h-full overflow-y-auto">
              <ObservationForm
                initialData={{
                  ...editingPin,
                  lat: editingPin.lat,
                  lng: editingPin.lng,
                  tempId: editingPin.id,
                  photos: [],
                  status: 'pendiente',
                  municipio: 'Sabinas Hidalgo'
                }}
                onSave={handleCreateObservation}
                onCancel={() => setEditingPin(null)}
                user={userData}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const RegistryView = () => {
    const [filter, setFilter] = useState('todos');

    const filteredObs = visibleObservations.filter(o => {
      if (filter === 'todos') return true;
      return o.status === filter;
    });

    const openReview = (obs) => {
      setSelectedObs(obs);
    };

    return (
      <div className="p-4 max-w-7xl mx-auto space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <h2 className="text-2xl font-serif font-bold text-emerald-900">Registros y Observaciones</h2>
          <div className="flex bg-white rounded-lg shadow-sm p-1 border border-stone-200">
            {['todos', 'pendiente', 'aceptado', 'rechazado'].map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-4 py-1.5 rounded-md text-sm capitalize transition-all ${filter === f ? 'bg-emerald-100 text-emerald-800 font-bold' : 'text-stone-600 hover:bg-stone-50'}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredObs.length === 0 && <div className="col-span-full py-12 text-center text-stone-500">No se encontraron registros.</div>}
          {filteredObs.map(obs => (
            <div key={obs.id} onClick={() => openReview(obs)} className="bg-white rounded-lg border border-stone-200 shadow-sm hover:shadow-md transition-shadow cursor-pointer overflow-hidden group">
              <div className="h-40 bg-stone-200 relative">
                {obs.photos?.[0] ? (
                  <img src={obs.photos[0]} className="w-full h-full object-cover" alt="Tree" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-stone-400 bg-stone-100">
                    <Trees size={40} />
                  </div>
                )}
                <div className="absolute top-2 right-2">
                  <Badge status={obs.status} />
                </div>
                <div className="absolute bottom-0 left-0 w-full bg-gradient-to-t from-black/70 to-transparent p-3 text-white">
                  <div className="font-bold truncate">{obs.commonName || 'Sin Nombre'}</div>
                  <div className="text-xs italic opacity-90">{obs.scientificName}</div>
                </div>
              </div>
              <div className="p-4 text-sm text-stone-600 space-y-1">
                <div className="flex justify-between">
                  <span>Fecha:</span>
                  <span className="font-medium text-stone-800">{new Date(obs.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Autor:</span>
                  <span className="font-medium text-stone-800">{obs.userName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Municipio:</span>
                  <span className="font-medium text-stone-800">{obs.municipio}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {selectedObs && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm overflow-y-auto">
            <div className="w-full max-w-4xl bg-white rounded-lg shadow-2xl overflow-hidden my-8">
              <div className="max-h-[85vh] overflow-y-auto">
                <ObservationForm
                  initialData={selectedObs}
                  isReadOnly={true}
                  onCancel={() => setSelectedObs(null)}
                />

                {(userData.role === 'Admin' || userData.role === 'Revisor') && (
                  <div className="bg-stone-50 p-6 border-t border-stone-200">
                    <h4 className="font-bold text-stone-800 mb-4 flex items-center gap-2"><Eye size={18} /> Zona de Revisión</h4>
                    <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                      <input
                        id="comment-box"
                        className="flex-1 border rounded p-2 text-sm w-full"
                        placeholder="Razón de rechazo o comentario de aprobación..."
                        defaultValue={selectedObs.reviewerComment || ''}
                      />
                      <div className="flex gap-2 w-full sm:w-auto">
                        <Button variant="danger" className="flex-1 sm:flex-none" onClick={() => handleUpdateStatus(selectedObs.id, 'rechazado', document.getElementById('comment-box').value)}>Rechazar</Button>
                        <Button variant="primary" className="flex-1 sm:flex-none" onClick={() => handleUpdateStatus(selectedObs.id, 'aceptado', document.getElementById('comment-box').value)}>Aprobar</Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const AdminDashboard = () => {
    const total = observations.length;
    const accepted = observations.filter(o => o.status === 'aceptado').length;
    const pending = observations.filter(o => o.status === 'pendiente').length;

    const speciesCount = observations.reduce((acc, curr) => {
      acc[curr.commonName] = (acc[curr.commonName] || 0) + 1;
      return acc;
    }, {});
    const topSpecies = Object.entries(speciesCount).sort((a, b) => b[1] - a[1]).slice(0, 3);

    const printReport = () => {
      window.print();
    };

    return (
      <div className="p-6 max-w-7xl mx-auto space-y-8 animate-in fade-in bg-white min-h-screen">
        <div className="flex justify-between items-center border-b pb-4">
          <div>
            <h1 className="text-3xl font-serif font-bold text-emerald-900">Panel de Control & Reportes</h1>
            <p className="text-stone-500">Visualización de datos biológicos y gestión del sistema.</p>
          </div>
          <Button variant="outline" onClick={printReport} className="hide-on-print">
            <Printer size={18} /> Imprimir Reporte PDF
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="p-4 border-l-4 border-l-blue-500">
            <div className="text-sm text-stone-500">Total Registros</div>
            <div className="text-3xl font-bold">{total}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-emerald-500">
            <div className="text-sm text-stone-500">Aceptados</div>
            <div className="text-3xl font-bold">{accepted}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-yellow-500">
            <div className="text-sm text-stone-500">Pendientes</div>
            <div className="text-3xl font-bold">{pending}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-purple-500">
            <div className="text-sm text-stone-500">Especies Únicas</div>
            <div className="text-3xl font-bold">{Object.keys(speciesCount).length}</div>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Card className="p-6">
            <h3 className="font-bold text-stone-700 mb-4">Top Especies Registradas</h3>
            <div className="space-y-4">
              {topSpecies.map(([name, count], idx) => (
                <div key={name}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>{name}</span>
                    <span className="font-bold">{count}</span>
                  </div>
                  <div className="w-full bg-stone-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-emerald-600 h-2.5 rounded-full"
                      style={{ width: `${(count / total) * 100}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6">
            <h3 className="font-bold text-stone-700 mb-4">Estado de Salud General</h3>
            <div className="flex items-end justify-around h-40 pt-4 border-b border-stone-200">
              {['Excelente', 'Buena', 'Regular', 'Mala'].map(status => {
                const count = observations.filter(o => o.condition === status).length;
                const height = total ? (count / total) * 100 : 0;
                return (
                  <div key={status} className="flex flex-col items-center gap-2 group w-full">
                    <div
                      className="w-8 bg-emerald-800/80 rounded-t transition-all group-hover:bg-emerald-600 relative"
                      style={{ height: `${height}%`, minHeight: '4px' }}
                    >
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs font-bold">{count}</span>
                    </div>
                    <span className="text-xs text-stone-600">{status}</span>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        <div className="mt-8">
          <h3 className="font-bold text-stone-700 mb-4">Distribución Biológica (Algoritmo de Densidad)</h3>
          <div className="border border-stone-300 rounded overflow-hidden">
            <InteractiveMap
              mode="view"
              markers={observations.filter(o => o.status === 'aceptado')}
              showDistribution={true}
            />
          </div>
        </div>
      </div>
    );
  };

  if (view === 'login') return <LoginForm onLogin={() => setView('dashboard')} onDemoLogin={handleDemoLogin} />;
  if (view === 'welcome') return <WelcomePage onEnter={() => user ? setView('dashboard') : setView('login')} />;

  return (
    <div className="min-h-screen bg-[#f7f9f7] font-sans text-stone-800">
      <style>{`
        @media print {
            .hide-on-print { display: none !important; }
            .print-only-footer { display: block !important; }
            body { background: white; }
        }
      `}</style>
      <Navbar />
      <main className="pb-12">
        {view === 'dashboard' && <RegistryView />}
        {view === 'collector' && <CollectorView />}
        {view === 'registry' && <RegistryView />}
        {view === 'admin' && <AdminDashboard />}
      </main>
    </div>
  );
};

export default BioRegistroApp;