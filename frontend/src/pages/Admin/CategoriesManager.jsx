import React, { useState, useEffect, useMemo } from 'react';import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Switch } from '../../components/ui/switch';
import { 
  Plus, 
  Trash2, 
  Save,
  Loader2,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus
} from 'lucide-react';
import { useToast } from '../../hooks/use-toast';
import { projectService, resolveImageUrl } from '../../services/api';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const CategoriesManager = () => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState([]);

  // Icônes proposées pour les catégories (le nom aide à choisir)
  const defaultIcons = [
    ['🏠', 'Maison'], ['🏡', 'Maison avec jardin'], ['🏘️', 'Multifamiliale / plex'], ['🏢', 'Immeuble à logements'],
    ['🏬', 'Commercial'], ['🏚️', 'Rénovation / maison ancienne'], ['🏗️', 'Construction / agrandissement'],
    ['🏔️', 'Chalet / montagne'], ['🛖', 'Cabane / camp'], ['🎣', 'Cabane à pêche'], ['⛺', 'Camping / prêt-à-camper'],
    ['🌲', 'Forêt / bord de lac'], ['🚗', 'Garage'], ['🧱', 'Fondation / maçonnerie'], ['🪟', 'Fenêtres / verrière'],
    ['☀️', 'Solarium'], ['🔥', 'Foyer'], ['🍳', 'Cuisine'], ['🛁', 'Salle de bain'], ['🛋️', 'Aménagement intérieur'],
    ['🪑', 'Meuble / ébénisterie'], ['🪵', 'Bois'], ['🚪', 'Portes / accès'], ['♿', 'Accessibilité'],
    ['📐', 'Dessins techniques'], ['📏', 'Plans / mesures'], ['✏️', 'Esquisse'], ['🏛️', 'Architectural / patrimoine'],
    ['⛪', 'Bâtiment institutionnel'], ['🌿', 'Écologique'], ['🌱', 'Petit projet'], ['💡', 'Idées'], ['✨', 'Autre'],
  ];

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${BACKEND_URL}/api/admin/content/categories`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      
      if (data.success) {
        setCategories(data.data);
      }
    } catch (error) {
      toast({
        title: "Erreur",
        description: "Impossible de charger les catégories",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (index, field, value) => {
    setCategories(prev => prev.map((cat, i) => 
      i === index ? { ...cat, [field]: value } : cat
    ));
  };

  const toggleVisibility = (index) => {
    setCategories(prev => prev.map((cat, i) => 
      i === index ? { ...cat, is_visible: !cat.is_visible } : cat
    ));
  };

  const addCategory = () => {
    setCategories(prev => [...prev, {
      id: `new-${Date.now()}`,
      name: '',
      description: '',
      icon: '📁',
      is_visible: true,
      order: prev.length + 1
    }]);
  };

  const removeCategory = (index) => {
    if (categories.length > 1) {
      setCategories(prev => prev.filter((_, i) => i !== index));
    }
  };

  // Flèches monter / descendre : le nouvel ordre est enregistré tout de suite
  const moveCategory = (index, sens) => {
    const cible = index + sens;
    if (cible < 0 || cible >= categories.length) return;
    const liste = [...categories];
    [liste[index], liste[cible]] = [liste[cible], liste[index]];
    const ordonnee = liste.map((c, i) => ({ ...c, order: i + 1 }));
    setCategories(ordonnee);
    saveCategories(ordonnee);
  };

  const saveCategories = async (liste) => {
    const categories_ = Array.isArray(liste) ? liste : categories;
    if (categories_.some(c => !(c.name || '').trim())) {
      toast({
        title: "Une catégorie n'a pas de nom",
        description: "Écrivez son nom ou supprimez-la avec la poubelle avant de sauvegarder.",
        variant: "destructive"
      });
      return;
    }
    try {
      setSaving(true);
      const token = localStorage.getItem('authToken');
      
      const response = await fetch(`${BACKEND_URL}/api/admin/content/categories`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(categories_)
      });

      const data = await response.json();
      
      if (data.success) {
        toast({
          title: "✅ Catégories sauvegardées",
          description: "Les modifications seront visibles sur le site"
        });
      }
    } catch (error) {
      toast({
        title: "Erreur",
        description: "Impossible de sauvegarder",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };

  // Compter les catégories visibles
  const visibleCategories = useMemo(() => categories.filter(c => c.is_visible), [categories]);
  const visibleCount = visibleCategories.length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Catégories d'inspiration</h2>
          <p className="text-gray-600 mt-1">
            Gérez les catégories affichées sur la page d'accueil
            <span className="ml-2 px-2 py-1 bg-teal-100 text-teal-700 rounded-full text-sm">
              {visibleCount} visible{visibleCount > 1 ? 's' : ''} sur {categories.length}
            </span>
          </p>
        </div>
        <Button onClick={addCategory} variant="outline">
          <Plus className="w-4 h-4 mr-2" />
          Ajouter
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderOpen className="w-5 h-5" />
            Catégories pour "Inspirations par catégorie"
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-gray-600 mb-4">
            Activez/désactivez les catégories qui apparaissent sur la page d'accueil. 
            Seules les catégories <span className="text-green-600 font-semibold">activées</span> seront visibles.
          </p>
          
          {categories.map((category, index) => (
            <div 
              key={category.id || index} 
              className={`p-4 border rounded-lg transition-all ${
                category.is_visible 
                  ? 'bg-white border-green-200 shadow-sm' 
                  : 'bg-gray-50 border-gray-200 opacity-60'
              }`}
            >
              <div className="flex flex-wrap md:flex-nowrap items-center gap-3 md:gap-4">
<div className="flex flex-col shrink-0">
                  <button type="button" onClick={() => moveCategory(index, -1)} disabled={saving || index === 0}
                    title="Monter" aria-label="Monter" className="p-0.5 rounded hover:bg-stone-100 disabled:opacity-25" data-testid={`categorie-monter-${index}`}>
                    <ChevronUp className="w-5 h-5 text-slate-600" />
                  </button>
                  <button type="button" onClick={() => moveCategory(index, 1)} disabled={saving || index === categories.length - 1}
                    title="Descendre" aria-label="Descendre" className="p-0.5 rounded hover:bg-stone-100 disabled:opacity-25" data-testid={`categorie-descendre-${index}`}>
                    <ChevronDown className="w-5 h-5 text-slate-600" />
                  </button>
                </div>
                
                {/* Icône */}
                <div className="relative w-14 h-14 shrink-0 border rounded-lg bg-white flex items-center justify-center text-2xl">
                  {/* L'icône est affichée seule ; la liste (avec les noms) s'ouvre en touchant la case */}
                  <span aria-hidden="true">{category.icon}</span>
                  <select
                    value={category.icon}
                    onChange={(e) => handleChange(index, 'icon', e.target.value)}
                    aria-label="Choisir une icône"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  >
                    {category.icon && !defaultIcons.some(([icon]) => icon === category.icon) && (
                      <option value={category.icon}>{category.icon}</option>
                    )}
                    {defaultIcons.map(([icon, label]) => (
                      <option key={icon} value={icon}>{icon}  {label}</option>
                    ))}
                  </select>
                </div>
                
                {/* Photo de la catégorie (affichée sur l'accueil quand la catégorie n'a pas encore de projet) */}
                <label className="relative w-20 h-14 shrink-0 border rounded-lg bg-stone-50 overflow-hidden cursor-pointer flex items-center justify-center" title="Choisir une photo pour cette catégorie">
                  {category.image ? (
                    <img src={resolveImageUrl(category.image)} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center text-[10px] text-gray-500"><ImagePlus className="w-4 h-4" />Photo</span>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const res = await projectService.uploadImage(file);
                        if (res.success) {
                          handleChange(index, 'image', res.imageUrl);
                          toast({ title: "Photo ajoutée", description: "Cliquez sur Sauvegarder pour l'enregistrer" });
                        }
                      } catch {
                        toast({ title: "Erreur", description: "Photo non téléversée", variant: "destructive" });
                      }
                    }}
                  />
                </label>

                {/* Nom et description */}
                <div className="w-full md:w-auto md:flex-1 order-last md:order-none grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-gray-500">Nom de la catégorie</Label>
                    <Input
                      value={category.name}
                      onChange={(e) => handleChange(index, 'name', e.target.value)}
                      placeholder="Nom de la catégorie"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-gray-500">Description</Label>
                    <Input
                      value={category.description || ''}
                      onChange={(e) => handleChange(index, 'description', e.target.value)}
                      placeholder="Description courte"
                      className="mt-1"
                    />
                  </div>
                </div>
                
                {/* Actions */}
                <div className="ml-auto md:ml-0 flex items-center gap-3">
                  <Button
                    size="sm"
                    variant={category.is_visible ? "default" : "outline"}
                    className={category.is_visible ? "bg-green-600 hover:bg-green-700" : ""}
                    onClick={() => toggleVisibility(index)}
                  >
                    {category.is_visible ? (
                      <><Eye className="w-4 h-4 mr-1" /> Visible</>
                    ) : (
                      <><EyeOff className="w-4 h-4 mr-1" /> Masqué</>
                    )}
                  </Button>
                  
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => removeCategory(index)}
                    disabled={categories.length <= 1}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
          
          <div className="flex gap-2 pt-4 border-t">
            <Button 
              onClick={saveCategories} 
              disabled={saving}
              className="bg-teal-600 hover:bg-teal-700"
            >
              {saving ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Sauvegarde...</>
              ) : (
                <><Save className="w-4 h-4 mr-2" /> Sauvegarder les catégories</>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Aperçu */}
      <Card>
        <CardHeader>
          <CardTitle>Aperçu sur la page d'accueil</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {visibleCategories.map((category) => (
              <div key={category.id} className="p-4 bg-stone-50 rounded-lg text-center">
                <span className="text-3xl">{category.icon}</span>
                <p className="font-semibold text-sm mt-2">{category.name}</p>
              </div>
            ))}
          </div>
          {visibleCount === 0 && (
            <p className="text-center text-gray-500 py-8">
              Aucune catégorie visible. Activez au moins une catégorie.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default CategoriesManager;
