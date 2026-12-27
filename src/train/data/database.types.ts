
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "train_cardio": {
                  Row: {
                    "avg_hr": number | null,"created_at": string,"deleted_at": string | null,"deleted_by": string | null,"distance_m": number | null,"duration_s": number | null,"exercise_id": string,"external_key": string | null,"id": string,"import_id": string | null,"last_change_id": string | null,"local_date": string,"max_hr": number | null,"revision": number,"rpe": number | null,"source": string,"started_at": string,"type": string | null,"updated_at": string,"user_id": string,"workout_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avg_hr"?: number | null,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"exercise_id": string,"external_key"?: string | null,"id": string,"import_id"?: string | null,"last_change_id"?: string | null,"local_date": string,"max_hr"?: number | null,"revision"?: number,"rpe"?: number | null,"source"?: string,"started_at": string,"type"?: string | null,"updated_at"?: string,"user_id"?: string,"workout_id"?: string | null
                  }
                  Update: {
                    "avg_hr"?: number | null,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"exercise_id"?: string,"external_key"?: string | null,"id"?: string,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string,"max_hr"?: number | null,"revision"?: number,"rpe"?: number | null,"source"?: string,"started_at"?: string,"type"?: string | null,"updated_at"?: string,"user_id"?: string,"workout_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_cardio_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_cardio_user_id_import_id_fkey"
      columns: ["user_id","import_id"]
isOneToOne: false
      referencedRelation: "train_imports"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_cardio_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_cardio_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_exercise_aliases": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"external_name": string,"id": string,"source": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id": string,"external_name": string,"id"?: string,"source": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id"?: string,"external_name"?: string,"id"?: string,"source"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_exercise_aliases_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"train_exercise_info": {
                  Row: {
                    "created_at": string,"exercise_id": string,"id": string,"lang": string,"review": string,"steps": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exercise_id": string,"id"?: string,"lang": string,"review": string,"steps": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"exercise_id"?: string,"id"?: string,"lang"?: string,"review"?: string,"steps"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_exercise_info_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"train_exercise_muscles": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"id": string,"muscle": string,"needs_review": boolean,"share": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id": string,"id"?: string,"muscle": string,"needs_review"?: boolean,"share": number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id"?: string,"id"?: string,"muscle"?: string,"needs_review"?: boolean,"share"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_exercise_muscles_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"train_exercise_settings": {
                  Row: {
                    "button_step_kg": number,"created_at": string,"exercise_id": string,"id": string,"last_change_id": string | null,"rep_max": number | null,"rep_min": number | null,"rest_s": number | null,"revision": number,"step_kg": number | null,"target_rpe": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "button_step_kg"?: number,"created_at"?: string,"exercise_id": string,"id"?: string,"last_change_id"?: string | null,"rep_max"?: number | null,"rep_min"?: number | null,"rest_s"?: number | null,"revision"?: number,"step_kg"?: number | null,"target_rpe"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "button_step_kg"?: number,"created_at"?: string,"exercise_id"?: string,"id"?: string,"last_change_id"?: string | null,"rep_max"?: number | null,"rep_min"?: number | null,"rest_s"?: number | null,"revision"?: number,"step_kg"?: number | null,"target_rpe"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_exercise_settings_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"train_exercises": {
                  Row: {
                    "archived_at": string | null,"category": string | null,"created_at": string,"equipment": string | null,"id": string,"info_from": string | null,"kind": string,"level": string | null,"load_kind": string,"movement": string | null,"name_en": string | null,"name_lt": string,"name_review": string,"source": string,"source_id": string | null,"source_license": string | null,"source_version": string | null,"step_kg": number | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"category"?: string | null,"created_at"?: string,"equipment"?: string | null,"id"?: string,"info_from"?: string | null,"kind": string,"level"?: string | null,"load_kind": string,"movement"?: string | null,"name_en"?: string | null,"name_lt": string,"name_review"?: string,"source"?: string,"source_id"?: string | null,"source_license"?: string | null,"source_version"?: string | null,"step_kg"?: number | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"category"?: string | null,"created_at"?: string,"equipment"?: string | null,"id"?: string,"info_from"?: string | null,"kind"?: string,"level"?: string | null,"load_kind"?: string,"movement"?: string | null,"name_en"?: string | null,"name_lt"?: string,"name_review"?: string,"source"?: string,"source_id"?: string | null,"source_license"?: string | null,"source_version"?: string | null,"step_kg"?: number | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_exercises_info_from_fkey"
      columns: ["info_from"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    }
                  ]
                },"train_imports": {
                  Row: {
                    "continues_import_id": string | null,"counts": Json | null,"created_at": string,"file_hash": string,"id": string,"source": string,"undone_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "continues_import_id"?: string | null,"counts"?: Json | null,"created_at"?: string,"file_hash": string,"id"?: string,"source": string,"undone_at"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "continues_import_id"?: string | null,"counts"?: Json | null,"created_at"?: string,"file_hash"?: string,"id"?: string,"source"?: string,"undone_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_imports_continues_fk"
      columns: ["user_id","continues_import_id"]
isOneToOne: false
      referencedRelation: "train_imports"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_profiles": {
                  Row: {
                    "created_at": string,"timezone": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"timezone"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"timezone"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"train_routine_exercises": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"id": string,"note": string | null,"position": number,"routine_id": string,"sets": number | null,"superset_group": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id": string,"id"?: string,"note"?: string | null,"position"?: number,"routine_id": string,"sets"?: number | null,"superset_group"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id"?: string,"id"?: string,"note"?: string | null,"position"?: number,"routine_id"?: string,"sets"?: number | null,"superset_group"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_routine_exercises_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_routine_exercises_user_id_routine_id_fkey"
      columns: ["user_id","routine_id"]
isOneToOne: false
      referencedRelation: "train_routines"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_routines": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"last_change_id": string | null,"name": string,"position": number,"revision": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"last_change_id"?: string | null,"name": string,"position"?: number,"revision"?: number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"last_change_id"?: string | null,"name"?: string,"position"?: number,"revision"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"train_sets": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"deleted_at": string | null,"duration_s": number | null,"id": string,"position": number,"reps": number | null,"rpe": number | null,"set_type": string,"updated_at": string,"user_id": string,"weight_kg": number | null,"workout_exercise_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"duration_s"?: number | null,"id": string,"position"?: number,"reps"?: number | null,"rpe"?: number | null,"set_type"?: string,"updated_at"?: string,"user_id"?: string,"weight_kg"?: number | null,"workout_exercise_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"duration_s"?: number | null,"id"?: string,"position"?: number,"reps"?: number | null,"rpe"?: number | null,"set_type"?: string,"updated_at"?: string,"user_id"?: string,"weight_kg"?: number | null,"workout_exercise_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_sets_user_id_workout_exercise_id_fkey"
      columns: ["user_id","workout_exercise_id"]
isOneToOne: false
      referencedRelation: "train_workout_exercises"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_sets_user_id_workout_exercise_id_fkey"
      columns: ["user_id","workout_exercise_id"]
isOneToOne: false
      referencedRelation: "train_workout_exercises_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_suggestions": {
                  Row: {
                    "advise_specialist": boolean,"based_on_workout_id": string,"created_at": string,"decided_at": string | null,"exercise_id": string,"facts": NonNullable<Json>,"final_reps": (number)[] | null,"final_weight_kg": number | null,"id": string,"last_change_id": string | null,"revision": number,"rule_code": string,"rule_version": string,"status": string,"suggested_reps": (number)[],"suggested_weight_kg": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "advise_specialist"?: boolean,"based_on_workout_id": string,"created_at"?: string,"decided_at"?: string | null,"exercise_id": string,"facts"?: NonNullable<Json>,"final_reps"?: (number)[] | null,"final_weight_kg"?: number | null,"id": string,"last_change_id"?: string | null,"revision"?: number,"rule_code": string,"rule_version": string,"status"?: string,"suggested_reps": (number)[],"suggested_weight_kg"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "advise_specialist"?: boolean,"based_on_workout_id"?: string,"created_at"?: string,"decided_at"?: string | null,"exercise_id"?: string,"facts"?: NonNullable<Json>,"final_reps"?: (number)[] | null,"final_weight_kg"?: number | null,"id"?: string,"last_change_id"?: string | null,"revision"?: number,"rule_code"?: string,"rule_version"?: string,"status"?: string,"suggested_reps"?: (number)[],"suggested_weight_kg"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_suggestions_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_suggestions_user_id_based_on_workout_id_fkey"
      columns: ["user_id","based_on_workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_suggestions_user_id_based_on_workout_id_fkey"
      columns: ["user_id","based_on_workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_workout_exercises": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"id": string,"note": string | null,"pain": boolean,"position": number,"superset_group": number | null,"updated_at": string,"user_id": string,"workout_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id": string,"id": string,"note"?: string | null,"pain"?: boolean,"position"?: number,"superset_group"?: number | null,"updated_at"?: string,"user_id"?: string,"workout_id": string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"exercise_id"?: string,"id"?: string,"note"?: string | null,"pain"?: boolean,"position"?: number,"superset_group"?: number | null,"updated_at"?: string,"user_id"?: string,"workout_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_workout_exercises_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_workout_exercises_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_workout_exercises_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_workouts": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"deleted_by": string | null,"ended_at": string | null,"external_key": string | null,"id": string,"import_id": string | null,"last_change_id": string | null,"local_date": string,"name": string | null,"note": string | null,"original_ended_at": string | null,"original_started_at": string | null,"revision": number,"routine_id": string | null,"session_rpe": number | null,"source": string,"started_at": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"ended_at"?: string | null,"external_key"?: string | null,"id": string,"import_id"?: string | null,"last_change_id"?: string | null,"local_date": string,"name"?: string | null,"note"?: string | null,"original_ended_at"?: string | null,"original_started_at"?: string | null,"revision"?: number,"routine_id"?: string | null,"session_rpe"?: number | null,"source"?: string,"started_at": string,"status": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"ended_at"?: string | null,"external_key"?: string | null,"id"?: string,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string,"name"?: string | null,"note"?: string | null,"original_ended_at"?: string | null,"original_started_at"?: string | null,"revision"?: number,"routine_id"?: string | null,"session_rpe"?: number | null,"source"?: string,"started_at"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "train_workouts_user_id_import_id_fkey"
      columns: ["user_id","import_id"]
isOneToOne: false
      referencedRelation: "train_imports"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_workouts_user_id_routine_id_fkey"
      columns: ["user_id","routine_id"]
isOneToOne: false
      referencedRelation: "train_routines"
      referencedColumns: ["user_id","id"]
    }
                  ]
                }
          }
          Views: {
            "train_cardio_live": {
                  Row: {
                    "avg_hr": number | null,"created_at": string,"deleted_at": string | null,"deleted_by": string | null,"distance_m": number | null,"duration_s": number | null,"exercise_id": string,"external_key": string | null,"id": string,"import_id": string | null,"last_change_id": string | null,"local_date": string,"max_hr": number | null,"revision": number,"rpe": number | null,"source": string,"started_at": string,"type": string | null,"updated_at": string,"user_id": string,"workout_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "avg_hr"?: number | null,"created_at"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"exercise_id"?: string | null,"external_key"?: string | null,"id"?: string | null,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string | null,"max_hr"?: number | null,"revision"?: number | null,"rpe"?: number | null,"source"?: string | null,"started_at"?: string | null,"type"?: string | null,"updated_at"?: string | null,"user_id"?: string | null,"workout_id"?: string | null
                         }
                        Update: {
                           "avg_hr"?: number | null,"created_at"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"distance_m"?: number | null,"duration_s"?: number | null,"exercise_id"?: string | null,"external_key"?: string | null,"id"?: string | null,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string | null,"max_hr"?: number | null,"revision"?: number | null,"rpe"?: number | null,"source"?: string | null,"started_at"?: string | null,"type"?: string | null,"updated_at"?: string | null,"user_id"?: string | null,"workout_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "train_cardio_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_cardio_user_id_import_id_fkey"
      columns: ["user_id","import_id"]
isOneToOne: false
      referencedRelation: "train_imports"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_cardio_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_cardio_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_history_summary": {
                  Row: {
                    "avg_hr": number | null,"cardio_count": number | null,"cardio_type": string | null,"distance_m": number | null,"duration_s": number | null,"ended_at": string | null,"exercise_count": number | null,"exercise_ids": (string)[] | null,"has_pain": boolean | null,"id": string | null,"kind": string | null,"local_date": string | null,"name": string | null,"note": string | null,"revision": number | null,"rpe": number | null,"set_count": number | null,"source": string | null,"started_at": string | null,"status": string | null,"working_sets": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"train_sets_live": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"deleted_at": string | null,"duration_s": number | null,"id": string,"position": number,"reps": number | null,"rpe": number | null,"set_type": string,"updated_at": string,"user_id": string,"weight_kg": number | null,"workout_exercise_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "train_sets_user_id_workout_exercise_id_fkey"
      columns: ["user_id","workout_exercise_id"]
isOneToOne: false
      referencedRelation: "train_workout_exercises"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_sets_user_id_workout_exercise_id_fkey"
      columns: ["user_id","workout_exercise_id"]
isOneToOne: false
      referencedRelation: "train_workout_exercises_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_workout_exercises_live": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"exercise_id": string,"id": string,"note": string | null,"pain": boolean,"position": number,"superset_group": number | null,"updated_at": string,"user_id": string,"workout_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"deleted_at"?: string | null,"exercise_id"?: string | null,"id"?: string | null,"note"?: string | null,"pain"?: boolean | null,"position"?: number | null,"superset_group"?: number | null,"updated_at"?: string | null,"user_id"?: string | null,"workout_id"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"deleted_at"?: string | null,"exercise_id"?: string | null,"id"?: string | null,"note"?: string | null,"pain"?: boolean | null,"position"?: number | null,"superset_group"?: number | null,"updated_at"?: string | null,"user_id"?: string | null,"workout_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "train_workout_exercises_exercise_id_fkey"
      columns: ["exercise_id"]
isOneToOne: false
      referencedRelation: "train_exercises"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "train_workout_exercises_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_workout_exercises_user_id_workout_id_fkey"
      columns: ["user_id","workout_id"]
isOneToOne: false
      referencedRelation: "train_workouts_live"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"train_workouts_live": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"deleted_by": string | null,"ended_at": string | null,"external_key": string | null,"id": string,"import_id": string | null,"last_change_id": string | null,"local_date": string,"name": string | null,"note": string | null,"revision": number,"routine_id": string | null,"session_rpe": number | null,"source": string,"started_at": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"ended_at"?: string | null,"external_key"?: string | null,"id"?: string | null,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string | null,"name"?: string | null,"note"?: string | null,"revision"?: number | null,"routine_id"?: string | null,"session_rpe"?: number | null,"source"?: string | null,"started_at"?: string | null,"status"?: string | null,"updated_at"?: string | null,"user_id"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"ended_at"?: string | null,"external_key"?: string | null,"id"?: string | null,"import_id"?: string | null,"last_change_id"?: string | null,"local_date"?: string | null,"name"?: string | null,"note"?: string | null,"revision"?: number | null,"routine_id"?: string | null,"session_rpe"?: number | null,"source"?: string | null,"started_at"?: string | null,"status"?: string | null,"updated_at"?: string | null,"user_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "train_workouts_user_id_import_id_fkey"
      columns: ["user_id","import_id"]
isOneToOne: false
      referencedRelation: "train_imports"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "train_workouts_user_id_routine_id_fkey"
      columns: ["user_id","routine_id"]
isOneToOne: false
      referencedRelation: "train_routines"
      referencedColumns: ["user_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "train_data_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"train_decide_suggestion":
{ Args: { "p": Json }; Returns: Json
                           },
"train_hevy_summary":
{ Args: { "p_keys": (string)[] }; Returns: Json
                           },
"train_last_sets":
{ Args: { "p_exercise_ids"?: (string)[] }; Returns: {
              "completed_at": string,"duration_s": number,"exercise_id": string,"exercise_position": number,"local_date": string,"reps": number,"rpe": number,"set_position": number,"set_type": string,"started_at": string,"weight_kg": number,"workout_exercise_id": string,"workout_id": string
            }[]
                           },
"train_local_date":
{ Args: { "ts": string }; Returns: string
                           },
"train_num":
{ Args: { "j": Json,"k": string }; Returns: number
                           },
"train_reps_ok":
{ Args: { "r": (number)[] }; Returns: boolean
                           },
"train_save_cardio":
{ Args: { "p": Json }; Returns: Json
                           },
"train_save_exercise_settings":
{ Args: { "p": Json }; Returns: Json
                           },
"train_save_routine":
{ Args: { "p": Json }; Returns: Json
                           },
"train_save_suggestion":
{ Args: { "p": Json }; Returns: Json
                           },
"train_save_workout":
{ Args: { "p": Json }; Returns: Json
                           },
"train_schema_version":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"train_set_cardio_deleted":
{ Args: { "p_base_revision": number,"p_change_id": string,"p_deleted": boolean,"p_id": string }; Returns: Json
                           },
"train_set_routine_archived":
{ Args: { "p_archived": boolean,"p_base_revision": number,"p_change_id": string,"p_id": string }; Returns: Json
                           },
"train_set_workout_deleted":
{ Args: { "p_base_revision": number,"p_change_id": string,"p_deleted": boolean,"p_id": string }; Returns: Json
                           },
"train_ts":
{ Args: { "j": Json,"k": string }; Returns: string
                           },
"train_txt":
{ Args: { "j": Json,"k": string }; Returns: string
                           },
"train_undo_import":
{ Args: { "p_import_id": string,"p_include_edited"?: boolean }; Returns: Json
                           },
"train_uuid":
{ Args: { "j": Json,"k": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
